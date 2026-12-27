"use client";
import { useState } from "react";
import { api, Form, Table, Tag, useApp, useData } from "../ui";

const skuOptions = rows => rows.filter(p => p.active).map(p => [p.id, `${p.sku} - ${p.name}`]);

export function Inbound() {
  const { can, run } = useApp();
  const [stock] = useData("/stock");
  const [locations] = useData("/locations");
  const [lots, reload] = useData("/lots");
  return <>
    <h2>Nhập kho</h2>
    {can("manager", "storekeeper") && stock.length > 0 && locations.length > 0 && <div className="card"><h3>Phiếu nhập</h3>
      <Form submit="Nhập kho" fields={[
        { name: "productId", label: "Sản phẩm", number: true, options: skuOptions(stock) },
        { name: "qty", label: "Số lượng", type: "number", min: 1 },
        { name: "location", label: "Vị trí", options: locations.map(l => [l.code, `${l.code} (còn ${l.capacity - l.used})`]) },
        { name: "expiry", label: "Hạn dùng (nếu có)", type: "date", required: false }]}
        onSubmit={async d => { const ok = await run(() => api("/receive", d), "Đã nhập kho"); if (ok) reload(); return ok; }} />
      <p className="muted">Hàng theo đơn đặt nhà cung cấp: nhận tại màn hình Đơn đặt hàng.</p></div>}
    <div className="card"><h3>Các lô đang tồn</h3><Table rows={lots} cols={[["Lô", "id"], ["SKU", "sku"], ["Tên", "name"], ["Vị trí", "location"],
      ["Số lượng", "qty"], ["Ngày nhập", "received"], ["Hạn dùng", l => l.expiry || "Không có"]]} /></div>
  </>;
}

export function Outbound() {
  const { can, run } = useApp();
  const [stock] = useData("/stock");
  const [rows, reload] = useData("/outbound");
  const write = can("manager", "storekeeper");
  const act = async (path, body, msg) => { const ok = await run(() => api(path, body), msg); if (ok) reload(); return ok; };
  return <>
    <h2>Xuất kho</h2>
    {write && stock.length > 0 && <div className="card"><h3>Tạo đơn xuất (giữ chỗ)</h3>
      <Form submit="Tạo đơn" fields={[{ name: "productId", label: "Sản phẩm", number: true, options: skuOptions(stock) },
        { name: "qty", label: "Số lượng", type: "number", min: 1 }, { name: "customer", label: "Khách hàng / nơi nhận" }]}
        onSubmit={d => act("/outbound", d, "Đã giữ chỗ")} />
      <p className="muted">Khi xác nhận xuất, hệ thống lấy lô theo FEFO (không có hạn thì FIFO).</p></div>}
    <div className="card"><Table rows={rows} cols={[["#", "id"], ["SKU", "sku"], ["Tên", "name"], ["Khách hàng", "customer"], ["Số lượng", "qty"],
      ["Ngày tạo", "created"], ["Trạng thái", r => <Tag s={r.status} />], ["", r => write && r.status === "RESERVED" && <>
        <button onClick={() => act(`/outbound/${r.id}/ship`, {}, "Đã xuất kho")}>Xác nhận xuất</button>
        <button className="danger" onClick={() => act(`/outbound/${r.id}/cancel`, {}, "Đã hủy đơn")}>Hủy</button></>]]} /></div>
  </>;
}

export function Stocktake() {
  const { can, run } = useApp();
  const [takes, reloadTakes] = useData("/stocktakes");
  const [locations] = useData("/locations");
  const [picked, setPicked] = useState(null);
  const current = takes.find(t => t.id === picked) || takes[0];
  const [lines, reloadLines] = useData(current ? `/stocktakes/${current.id}` : null);
  const write = can("manager", "storekeeper");
  const counting = current?.status === "COUNTING";
  const act = async (path, body, msg) => { const ok = await run(() => api(path, body), msg); if (ok) { reloadTakes(); reloadLines(); } return ok; };
  return <>
    <h2>Kiểm kê kho</h2>
    {write && !takes.some(t => t.status === "COUNTING") && <div className="card"><h3>Mở đợt kiểm kê</h3>
      <Form submit="Bắt đầu" fields={[{ name: "zone", label: "Phạm vi", options: [["", "Toàn kho"], ...[...new Set(locations.map(l => l.zone))].map(z => [z, "Khu " + z])] }]}
        onSubmit={async d => { setPicked(null); return act("/stocktakes", d, "Đã mở đợt kiểm kê"); }} /></div>}
    {current ? <div className="card">
      <div className="inline"><select value={current.id} onChange={e => setPicked(+e.target.value)}>
        {takes.map(t => <option key={t.id} value={t.id}>Đợt #{t.id} - {t.created}</option>)}</select><Tag s={current.status} /></div>
      <Table rows={lines} cols={[["Vị trí", "location"], ["Lô", "lot_id"], ["SKU", "sku"], ["Tên", "name"], ["Sổ sách", "system_qty"],
        ["Thực đếm", l => counting && write
          ? <form className="inline" key={l.id + ":" + l.counted_qty} onSubmit={e => { e.preventDefault(); act(`/stocktake-lines/${l.id}`, { qty: +new FormData(e.currentTarget).get("q") }, "Đã ghi số đếm"); }}>
              <input name="q" type="number" min="0" required defaultValue={l.counted_qty ?? ""} style={{ width: 90 }} /><button className="alt">Ghi</button></form>
          : l.counted_qty],
        ["Chênh lệch", l => l.counted_qty == null ? "" : l.counted_qty - l.system_qty]]} />
      {counting && can("manager") && <p>
        <button onClick={() => act(`/stocktakes/${current.id}/approve`, {}, "Đã duyệt và điều chỉnh tồn")}>Duyệt điều chỉnh</button>
        <button className="danger" onClick={() => act(`/stocktakes/${current.id}/cancel`, {}, "Đã hủy đợt kiểm")}>Hủy đợt</button></p>}
    </div> : <p className="muted">Chưa có đợt kiểm kê nào.</p>}
  </>;
}

const KIND = { NHAP: "Nhập", XUAT: "Xuất", KIEMKE: "Điều chỉnh kiểm kê" };
export function History() {
  const [rows] = useData("/movements");
  return <><h2>Lịch sử xuất nhập</h2><div className="card"><Table rows={rows} cols={[["Thời gian", "created"], ["Loại", r => KIND[r.kind]],
    ["SKU", "sku"], ["Lô", "lot_id"], ["Vị trí", "location"], ["Số lượng", r => r.qty > 0 ? `+${r.qty}` : r.qty], ["Người thực hiện", "who"]]} /></div></>;
}
