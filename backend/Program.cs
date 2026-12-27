using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(NpgsqlDataSource.Create(builder.Configuration["Db"]!));
builder.Services.AddSingleton<Db>();
builder.Services.AddSingleton<Forecasting>();
builder.Services.AddHostedService<AutoPoWorker>();
builder.Services.AddHttpClient("ai", c => c.BaseAddress = new Uri(builder.Configuration["AiUrl"]!));
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(o =>
{
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
    // Tài khoản bị khóa hoặc đổi vai trò thì phải đăng nhập lại
    o.Events.OnValidatePrincipal = async c =>
    {
        var db = c.HttpContext.RequestServices.GetRequiredService<Db>();
        var ok = await db.Query("SELECT 1 FROM users WHERE id=$1 AND role=$2 AND active",
            UserId(c.Principal!), c.Principal!.FindFirstValue(ClaimTypes.Role));
        if (ok.Count == 0) c.RejectPrincipal();
    };
});
builder.Services.AddAuthorization();
var app = builder.Build();

app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (PostgresException e) when (e.SqlState == "P0001" || e.SqlState.StartsWith("23") || e.SqlState.StartsWith("22"))
    {
        var msg = e.SqlState == "P0001" ? e.MessageText
            : e.SqlState == "23505" ? "Mã hoặc tên này đã tồn tại" : "Dữ liệu không hợp lệ";
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = msg });
    }
    catch (InvalidOperationException e)
    {
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = e.Message });
    }
});
app.UseAuthentication();
app.UseAuthorization();

static int UserId(ClaimsPrincipal u) => int.Parse(u.FindFirstValue(ClaimTypes.NameIdentifier)!);

app.MapPost("/api/login", async (Login b, Db db, HttpContext ctx) =>
{
    var u = (await db.Query("SELECT id, role, full_name FROM users WHERE username=$1 AND active AND password_hash=crypt($2,password_hash)",
        b.Username, b.Password)).FirstOrDefault();
    if (u is null) return Results.Json(new { error = "Sai tài khoản hoặc mật khẩu" }, statusCode: 401);
    var id = new ClaimsIdentity(new[] {
        new Claim(ClaimTypes.NameIdentifier, u["id"]!.ToString()!),
        new Claim(ClaimTypes.Role, (string)u["role"]!) }, CookieAuthenticationDefaults.AuthenticationScheme);
    await ctx.SignInAsync(new ClaimsPrincipal(id));
    return Results.Ok(u);
});

var api = app.MapGroup("/api").RequireAuthorization();
api.MapGet("/me", async (ClaimsPrincipal u, Db db) =>
    (await db.Query("SELECT id, role, full_name FROM users WHERE id=$1", UserId(u)))[0]);
api.MapPost("/logout", async (HttpContext ctx) => { await ctx.SignOutAsync(); return Results.Ok(); });
api.MapPost("/password", async (Password b, ClaimsPrincipal u, Db db) =>
{
    if (b.Next.Length < 6) return Results.BadRequest(new { error = "Mật khẩu mới tối thiểu 6 ký tự" });
    var n = await db.Exec("UPDATE users SET password_hash=crypt($1,gen_salt('bf')) WHERE id=$2 AND password_hash=crypt($3,password_hash)",
        b.Next, UserId(u), b.Current);
    return n == 1 ? Results.Ok() : Results.BadRequest(new { error = "Mật khẩu hiện tại không đúng" });
});

// ----- Đọc dữ liệu: mọi vai trò -----
void Read(string path, string sql) => api.MapGet(path, (Db db) => db.Query(sql));
Read("/stock", "SELECT * FROM stock ORDER BY sku");
Read("/products", "SELECT p.*, s.name AS supplier FROM products p JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.sku");
Read("/suppliers", "SELECT * FROM suppliers ORDER BY id");
Read("/locations", "SELECT c.*, COALESCE(sum(l.qty),0)::int AS used, COALESCE(string_agg(p.sku||' x'||l.qty, ', ') FILTER (WHERE l.qty>0),'') AS items FROM locations c LEFT JOIN lots l ON l.location=c.code LEFT JOIN products p ON p.id=l.product_id GROUP BY c.code ORDER BY c.code");
Read("/lots", "SELECT l.id, p.sku, p.name, l.location, l.qty, to_char(l.expiry,'YYYY-MM-DD') AS expiry, to_char(l.received_at,'YYYY-MM-DD') AS received FROM lots l JOIN products p ON p.id=l.product_id WHERE l.qty>0 ORDER BY p.sku, l.expiry NULLS LAST, l.received_at");
Read("/outbound", "SELECT o.id, p.sku, p.name, o.customer, o.qty, o.status, to_char(o.created_at,'DD/MM/YYYY HH24:MI') AS created FROM outbound_orders o JOIN products p ON p.id=o.product_id ORDER BY o.id DESC LIMIT 200");
Read("/stocktakes", "SELECT id, status, to_char(created_at,'DD/MM/YYYY HH24:MI') AS created FROM stocktakes ORDER BY id DESC");
Read("/orders", "SELECT o.id, p.sku, p.name, s.name AS supplier, o.qty, o.suggested_qty, o.status, round(o.ss,2) AS ss, round(o.rop,2) AS rop, o.horizon, o.model, to_char(o.created_at,'DD/MM/YYYY HH24:MI') AS created FROM purchase_orders o JOIN products p ON p.id=o.product_id JOIN suppliers s ON s.id=p.supplier_id ORDER BY o.id DESC");
Read("/alerts", "SELECT * FROM alerts ORDER BY kind, sku");
Read("/movements", "SELECT m.id, p.sku, m.lot_id, l.location, m.kind, m.qty, COALESCE(u.full_name,'Hệ thống') AS who, to_char(m.created_at,'DD/MM/YYYY HH24:MI') AS created FROM movements m JOIN lots l ON l.id=m.lot_id JOIN products p ON p.id=l.product_id LEFT JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 300");
api.MapGet("/stocktakes/{id:int}", (int id, Db db) => db.Query(
    "SELECT x.id, p.sku, p.name, l.location, x.lot_id, x.system_qty, x.counted_qty FROM stocktake_lines x JOIN lots l ON l.id=x.lot_id JOIN products p ON p.id=l.product_id WHERE x.stocktake_id=$1 ORDER BY l.location, x.lot_id", id));

// ----- Ghi dữ liệu theo vai trò -----
RouteHandlerBuilder Write(string path, Delegate handler, params string[] roles) =>
    api.MapPost(path, handler).RequireAuthorization(p => p.RequireRole(roles));
string[] manager = ["manager"], keeper = ["manager", "storekeeper"], buyer = ["manager", "purchaser"], admin = ["admin"];

Write("/products", (Product b, Db db) => db.Exec("INSERT INTO products(sku,name,category,unit,supplier_id,lead_time,z) VALUES($1,$2,$3,$4,$5,$6,$7)",
    b.Sku, b.Name, b.Category, b.Unit, b.SupplierId, b.LeadTime, b.Z), manager);
Write("/products/{id:int}", (int id, Product b, Db db) => db.Exec("UPDATE products SET sku=$1,name=$2,category=$3,unit=$4,supplier_id=$5,lead_time=$6,z=$7,active=$8 WHERE id=$9",
    b.Sku, b.Name, b.Category, b.Unit, b.SupplierId, b.LeadTime, b.Z, b.Active, id), manager);
Write("/suppliers", (Supplier b, Db db) => db.Exec("INSERT INTO suppliers(name,phone,email,address) VALUES($1,$2,$3,$4)",
    b.Name, b.Phone, b.Email, b.Address), buyer);
Write("/suppliers/{id:int}", (int id, Supplier b, Db db) => db.Exec("UPDATE suppliers SET name=$1,phone=$2,email=$3,address=$4,active=$5 WHERE id=$6",
    b.Name, b.Phone, b.Email, b.Address, b.Active, id), buyer);
Write("/locations", (Location b, Db db) => db.Exec("INSERT INTO locations VALUES($1,$2,$3)", b.Code, b.Zone, b.Capacity), manager);

Write("/receive", (Receive b, ClaimsPrincipal u, Db db) => db.Query("SELECT receive_stock($1,$2,$3::date,$4,$5)",
    b.ProductId, b.Location, b.Expiry, b.Qty, UserId(u)), keeper);
Write("/outbound", (Outbound b, Db db) => db.Query("SELECT reserve_order($1,$2,$3)", b.ProductId, b.Customer, b.Qty), keeper);
Write("/outbound/{id:int}/ship", (int id, ClaimsPrincipal u, Db db) => db.Exec("SELECT ship_order($1,$2)", id, UserId(u)), keeper);
Write("/outbound/{id:int}/cancel", (int id, Db db) => db.Exec("SELECT cancel_order($1)", id), keeper);

Write("/stocktakes", (StartCount b, ClaimsPrincipal u, Db db) => db.Query("SELECT start_stocktake($1,$2) AS id", b.Zone, UserId(u)), keeper);
Write("/stocktake-lines/{id:int}", (int id, Count b, Db db) => db.Exec("SELECT count_line($1,$2)", id, b.Qty), keeper);
Write("/stocktakes/{id:int}/approve", (int id, ClaimsPrincipal u, Db db) => db.Exec("SELECT approve_stocktake($1,$2)", id, UserId(u)), manager);
Write("/stocktakes/{id:int}/cancel", (int id, Db db) => db.Exec("UPDATE stocktakes SET status='CANCELLED' WHERE id=$1 AND status='COUNTING'", id), manager);

api.MapGet("/events", (Forecasting f) => f.Events()).RequireAuthorization(p => p.RequireRole(buyer));
Write("/event-forecast", (string date, string model, Forecasting f) => f.ForEvent(date, model), buyer);
Write("/forecast/{id:int}", (int id, int horizon, string model, Forecasting f) => f.Run(id, horizon, model), buyer);
Write("/orders/{id:int}/approve", (int id, Approve b, ClaimsPrincipal u, Db db) => db.Exec("SELECT approve_po($1,$2,$3)", id, b.Qty, UserId(u)), buyer);
Write("/orders/{id:int}/reject", (int id, ClaimsPrincipal u, Db db) => db.Exec("SELECT reject_po($1,$2)", id, UserId(u)), buyer);
Write("/orders/{id:int}/receive", (int id, ReceivePo b, ClaimsPrincipal u, Db db) => db.Exec("SELECT receive_po($1,$2,$3::date,$4)",
    id, b.Location, b.Expiry, UserId(u)), keeper);

api.MapGet("/users", (Db db) => db.Query("SELECT id, username, full_name, role, active FROM users ORDER BY id"))
    .RequireAuthorization(p => p.RequireRole(admin));
Write("/users", async (NewUser b, Db db) =>
{
    if (b.Password.Length < 6) throw new InvalidOperationException("Mật khẩu tối thiểu 6 ký tự");
    await db.Exec("INSERT INTO users(username,full_name,role,password_hash) VALUES($1,$2,$3,crypt($4,gen_salt('bf')))",
        b.Username, b.FullName, b.Role, b.Password);
}, admin);
Write("/users/{id:int}", async (int id, EditUser b, ClaimsPrincipal u, Db db) =>
{
    if (id == UserId(u) && (b.Role != "admin" || !b.Active))
        throw new InvalidOperationException("Không thể tự khóa hoặc tự hạ quyền");
    if (!string.IsNullOrEmpty(b.Password) && b.Password.Length < 6) throw new InvalidOperationException("Mật khẩu tối thiểu 6 ký tự");
    await db.Exec("UPDATE users SET full_name=$1, role=$2, active=$3 WHERE id=$4", b.FullName, b.Role, b.Active, id);
    if (!string.IsNullOrEmpty(b.Password))
        await db.Exec("UPDATE users SET password_hash=crypt($1,gen_salt('bf')) WHERE id=$2", b.Password, id);
}, admin);

app.Run();

record Login(string Username, string Password);
record Password(string Current, string Next);
record Product(string Sku, string Name, string Category, string Unit, int SupplierId, int LeadTime, decimal Z, bool Active = true);
record Supplier(string Name, string? Phone, string? Email, string? Address, bool Active = true);
record Location(string Code, string Zone, int Capacity);
record Receive(int ProductId, string Location, string? Expiry, int Qty);
record Outbound(int ProductId, string Customer, int Qty);
record StartCount(string? Zone);
record Count(int Qty);
record Approve(int Qty);
record ReceivePo(string Location, string? Expiry);
record NewUser(string Username, string FullName, string Role, string Password);
record EditUser(string FullName, string Role, bool Active, string? Password);
