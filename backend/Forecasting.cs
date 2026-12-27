public record AiResult(
    string model,
    decimal[] forecast,
    double sigma,
    string? requested_model = null,
    string? fallback_reason = null,
    string? sigma_method = null,
    int holdout_days = 0);
public record Holiday(string name, string date, int window);

/// <summary>Gọi AI Service rồi tính SS, ROP, Q_order và sinh phiếu Chờ duyệt.</summary>
public class Forecasting(Db db, IHttpClientFactory http)
{
    private async Task<(List<Dictionary<string, object?>>, AiResult)> Ask(int productId, int days, string model)
    {
        // Ngày không bán được tính là 0
        var rows = await db.Query(@"SELECT to_char(d,'YYYY-MM-DD') AS day, COALESCE(h.qty,0) AS qty
            FROM generate_series((SELECT min(day) FROM demand_history WHERE product_id=$1)::timestamp,
                                 (CURRENT_DATE-1)::timestamp, interval '1 day') d
            LEFT JOIN demand_history h ON h.product_id=$1 AND h.day=d::date ORDER BY d", productId);
        if (rows.Count < 7)
            throw new InvalidOperationException($"SKU chưa đủ lịch sử xuất kho (hiện có {rows.Count}/7 ngày)");
        var res = await http.CreateClient("ai").PostAsJsonAsync("/forecast", new
        {
            history = rows.Select(r => Convert.ToInt32(r["qty"])),
            end_date = rows.LastOrDefault()?["day"],
            days,
            model
        });
        if (!res.IsSuccessStatusCode) throw new InvalidOperationException("AI Service không dự báo được (cần ít nhất 7 ngày dữ liệu)");
        return (rows, (await res.Content.ReadFromJsonAsync<AiResult>())!);
    }

    private async Task<DateOnly> Today() =>
        DateOnly.Parse((string)(await db.Query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS d"))[0]["d"]!);

    public async Task<List<Holiday>> Events() =>
        (await http.CreateClient("ai").GetFromJsonAsync<List<Holiday>>($"/events?today={await Today():yyyy-MM-dd}"))!;

    /// <summary>Xếp hạng SKU theo nhu cầu dự báo trong cửa sổ mua sắm trước một dịp.</summary>
    public async Task<object> ForEvent(string date, string model)
    {
        var ev = (await Events()).FirstOrDefault(e => e.date == date)
            ?? throw new InvalidOperationException("Dịp không hợp lệ");
        var today = await Today();
        var end = DateOnly.Parse(ev.date);
        var start = end.AddDays(1 - ev.window);
        if (start < today) start = today;
        var products = await db.Query(@"SELECT s.id, s.sku, s.name, s.unit, s.lead_time, p.z,
            s.on_hand+s.incoming-s.reserved AS available FROM stock s JOIN products p ON p.id=s.id WHERE s.active ORDER BY s.sku");
        var items = new List<(double Total, Dictionary<string, object?> Row)>();
        var skipped = new List<object?>();
        foreach (var p in products)
        {
            try
            {
                var id = Convert.ToInt32(p["id"]);
                var (rows, f) = await Ask(id, end.DayNumber - today.DayNumber + 1, model);
                // forecast[0] ứng với hôm nay
                var window = f.forecast.Skip(start.DayNumber - today.DayNumber).ToList();
                var total = (double)window.Sum();
                var normal = rows.TakeLast(28).Average(r => Convert.ToInt32(r["qty"]));
                var lead = Convert.ToInt32(p["lead_time"]);
                var ss = (double)Convert.ToDecimal(p["z"]) * f.sigma * Math.Sqrt(lead);
                var need = Math.Max(0, (int)Math.Ceiling((double)f.forecast.Sum() + ss - Convert.ToInt32(p["available"])));
                // Đặt trước ngày dịp bắt đầu, hoặc sớm hơn nếu tồn sẽ xuống dưới SS trước đó
                var spare = Convert.ToInt32(p["available"]) - ss;
                var cumulative = 0.0;
                var runOut = f.forecast.TakeWhile(q => (cumulative += (double)q) <= spare).Count();
                var needBy = today.AddDays(runOut) < start ? today.AddDays(runOut) : start;
                var deadline = needBy.AddDays(-lead);
                p["model"] = f.model;
                p["demand"] = (int)Math.Round(total);
                p["uplift"] = normal > 0 ? Math.Round((total / window.Count / normal - 1) * 100) : null;
                p["need"] = need;
                p["order_by"] = (deadline < today ? today : deadline).ToString("dd/MM/yyyy");
                p["late"] = deadline < today;
                items.Add((total, p));
            }
            catch (InvalidOperationException) { skipped.Add(p["sku"]); }
        }
        return new
        {
            ev.name,
            from = start.ToString("dd/MM/yyyy"),
            to = end.ToString("dd/MM/yyyy"),
            daysAhead = end.DayNumber - today.DayNumber,
            items = items.OrderByDescending(i => i.Total).Select(i => i.Row),
            skipped
        };
    }

    public async Task<object> Run(int productId, int horizon, string model)
    {
        var product = (await db.Query("SELECT lead_time FROM products WHERE id=$1 AND active", productId)).FirstOrDefault()
            ?? throw new InvalidOperationException("SKU không tồn tại hoặc đã ngừng kinh doanh");
        var (rows, f) = await Ask(productId, Math.Max(horizon, Convert.ToInt32(product["lead_time"])), model);
        var r = (await db.Query("SELECT * FROM run_auto_po($1,$2,$3,$4,$5)",
            productId, f.forecast, (decimal)f.sigma, horizon, f.model))[0];
        r["model"] = f.model;
        r["requested_model"] = f.requested_model ?? model;
        r["fallback_reason"] = f.fallback_reason;
        r["sigma_method"] = f.sigma_method;
        r["holdout_days"] = f.holdout_days;
        r["forecast"] = f.forecast;
        r["history"] = rows.TakeLast(60).ToList();
        return r;
    }
}

/// <summary>Tự động rà soát tất cả SKU theo chu kỳ (mặc định 24 giờ).</summary>
public class AutoPoWorker(IServiceProvider sp, IConfiguration cfg, ILogger<AutoPoWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        await Task.Delay(TimeSpan.FromSeconds(30), stop);
        using var timer = new PeriodicTimer(TimeSpan.FromHours(cfg.GetValue("AutoPoHours", 24.0)));
        do
        {
            try
            {
                using var scope = sp.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<Db>();
                var forecasting = scope.ServiceProvider.GetRequiredService<Forecasting>();
                foreach (var p in await db.Query("SELECT id FROM products WHERE active ORDER BY id"))
                {
                    try { await forecasting.Run(Convert.ToInt32(p["id"]), 14, "xgboost"); }
                    catch (Exception e) { log.LogWarning("Auto-PO SKU {Id}: {Message}", p["id"], e.Message); }
                }
            }
            catch (Exception e) { log.LogError(e, "Auto-PO thất bại"); }
        } while (await timer.WaitForNextTickAsync(stop));
    }
}