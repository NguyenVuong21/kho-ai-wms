import json, urllib.request, http.cookiejar
B="http://localhost:3000/api"
def client(user):
    op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def call(path, body=None):
        req=urllib.request.Request(B+path, None if body is None else json.dumps(body).encode(), {"Content-Type":"application/json"})
        try:
            with op.open(req) as r:
                t=r.read(); return r.status, json.loads(t) if t else None
        except urllib.error.HTTPError as e:
            t=e.read(); return e.code, json.loads(t) if t else None
    assert call("/login",{"username":user,"password":"123456"})[0]==200, user
    return call
a,m,k,p=(client(u) for u in ["admin","manager","storekeeper","purchaser"])
res=[]
def check(name, r, code=200):
    res.append(r[0]==code); 
    if r[0]!=code: print("FAIL",name,r)
    return r[1]
for path in ["/me","/stock","/products","/suppliers","/locations","/lots","/outbound","/stocktakes","/orders","/alerts","/movements"]:
    check(path,m(path))
check("users",a("/users")); check("users denied",m("/users"),403)
check("new user",a("/users",{"username":"kho2","fullName":"Kho 2","role":"storekeeper","password":"123456"}))
check("dup user",a("/users",{"username":"kho2","fullName":"x","role":"storekeeper","password":"123456"}),400)
k2=client("kho2"); uid=[u for u in a("/users")[1] if u["username"]=="kho2"][0]["id"]
check("lock",a(f"/users/{uid}",{"fullName":"Kho 2","role":"storekeeper","active":False,"password":None})); check("locked session",k2("/stock"),401)
check("new supplier",p("/suppliers",{"name":"NCC 4","phone":None,"email":None,"address":None}))
prod={"sku":"SKU-006","name":"Đường 1kg","category":"Gia vị","unit":"gói","supplierId":4,"leadTime":5,"z":1.65}
check("new product",m("/products",prod)); check("edit product",m("/products/6",{**prod,"name":"Đường trắng 1kg","active":True}))
check("product denied",k("/products",prod),403)
check("location",m("/locations",{"code":"D-01","zone":"D","capacity":100}))
check("receive",k("/receive",{"productId":6,"location":"D-01","expiry":"2030-01-01","qty":50}))
check("over capacity",k("/receive",{"productId":6,"location":"D-01","expiry":None,"qty":999}),400)
check("reserve",k("/outbound",{"productId":6,"customer":"Cửa hàng A","qty":10})); check("ship",k("/outbound/1/ship",{}))
check("ship twice",k("/outbound/1/ship",{}),400)
check("reserve2",k("/outbound",{"productId":6,"customer":"B","qty":5})); check("cancel",k("/outbound/2/cancel",{}))
sid=check("take",k("/stocktakes",{"zone":"D"}))[0]["id"]
line=k(f"/stocktakes/{sid}")[1][0]
check("count",k(f"/stocktake-lines/{line['id']}",{"qty":38})); check("approve denied",k(f"/stocktakes/{sid}/approve",{}),403)
check("approve take",m(f"/stocktakes/{sid}/approve",{}))
for i,mod in [(1,"xgboost"),(2,"prophet"),(3,"moving_average"),(4,"xgboost"),(5,"xgboost")]:
    r=check("forecast "+mod,p(f"/forecast/{i}?horizon=14&model={mod}",{}))
    if r: print(i,r["model"],"av",r["available"],"SS",r["ss"],"ROP",r["rop"],"Q",r["q_order"],"po",r["po_id"])
pend=[o for o in p("/orders")[1] if o["status"]=="PENDING"]
print("pending",[(o["id"],o["sku"],o["qty"]) for o in pend])
if pend:
    check("approve po",p(f"/orders/{pend[0]['id']}/approve",{"qty":100})); check("receive po",k(f"/orders/{pend[0]['id']}/receive",{"location":"C-03","expiry":None}))
check("password",k("/password",{"current":"123456","next":"1234567"})); check("password back",k("/password",{"current":"1234567","next":"123456"}))
print(f"{sum(res)}/{len(res)} đạt")
