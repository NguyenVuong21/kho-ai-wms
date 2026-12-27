"use client";
import { useState } from "react";
import { api, Form, Table, useApp, useData } from "../ui";

export function Products() {
  const { can, run } = useApp();
  const [rows, reload] = useData("/products");
  const [suppliers] = useData("/suppliers");
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState("");
  const fields = [
    { name: "sku", label: "Mã SKU" }, { name: "name", label: "Tên sản phẩm" }, { name: "category", label: "Danh mục" },
    { name: "unit", label: "Đơn vị" },
    { name: "supplierId", label: "Nhà cung cấp", number: true, options: suppliers.filter(s => s.active || s.id === edit?.supplierId).map(s => [s.id, s.name]) },
    { name: "leadTime", label: "Lead Time (ngày)", type: "number", min: 1, default: 5 },
    { name: "z", label: "Mức phục vụ", number: true, default: 1.65, options: [[1.28, "90% (Z=1.28)"], [1.65, "95% (Z=1.65)"], [1.96, "97.5% (Z=1.96)"], [2.33, "99% (Z=2.33)"]] },
    ...(edit ? [{ name: "active", label: "Đang kinh doanh", type: "checkbox" }] : [])];
  return <>
    <h2>Danh mục sản phẩm</h2>
    {can("manager") && suppliers.length > 0 && <div className="card"><h3>{edit ? `Sửa ${edit.sku}` : "Thêm sản phẩm"}</h3>
      <Form key={edit?.id ?? "new"} fields={fields} initial={edit || {}} submit="Lưu" onCancel={edit && (() => setEdit(null))}
        onSubmit={async d => {
          const ok = await run(() => api(edit ? `/products/${edit.id}` : "/products", d), "Đã lưu sản phẩm");
          if (ok) { setEdit(null); reload(); }
          return ok;
        }} /></div>}
    <div className="card">
      <input placeholder="Tìm theo mã, tên, danh mục" value={q} onChange={e => setQ(e.target.value)} />
      <Table rows={rows.filter(r => `${r.sku} ${r.name} ${r.category}`.toLowerCase().includes(q.toLowerCase()))} cols={[
        ["SKU", "sku"], ["Tên", "name"], ["Danh mục", "category"], ["Đơn vị", "unit"], ["Nhà cung cấp", "supplier"],
        ["Lead Time", "lead_time"], ["Z", "z"], ["Trạng thái", r => r.active ? "Đang bán" : "Ngừng"],
        ["", r => can("manager") && <button className="alt" onClick={() => setEdit({ ...r, supplierId: r.supplier_id, leadTime: r.lead_time })}>Sửa</button>]]} />
    </div>
  </>;
}

export function Suppliers() {
  const { can, run } = useApp();
  const [rows, reload] = useData("/suppliers");
  const [edit, setEdit] = useState(null);
  const write = can("manager", "purchaser");
  return <>
    <h2>Nhà cung cấp</h2>
    {write && <div className="card"><h3>{edit ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</h3>
      <Form key={edit?.id ?? "new"} initial={edit || {}} submit="Lưu" onCancel={edit && (() => setEdit(null))}
        fields={[{ name: "name", label: "Tên" }, { name: "phone", label: "Điện thoại", required: false }, { name: "email", label: "Email", type: "email", required: false },
          { name: "address", label: "Địa chỉ", required: false }, ...(edit ? [{ name: "active", label: "Còn hợp tác", type: "checkbox" }] : [])]}
        onSubmit={async d => {
          const ok = await run(() => api(edit ? `/suppliers/${edit.id}` : "/suppliers", d), "Đã lưu nhà cung cấp");
          if (ok) { setEdit(null); reload(); }
          return ok;
        }} /></div>}
    <div className="card"><Table rows={rows} cols={[["Tên", "name"], ["Điện thoại", "phone"], ["Email", "email"], ["Địa chỉ", "address"],
      ["Trạng thái", r => r.active ? "Hợp tác" : "Ngừng"], ["", r => write && <button className="alt" onClick={() => setEdit(r)}>Sửa</button>]]} /></div>
  </>;
}

export function Locations() {
  const { can, run } = useApp();
  const [rows, reload] = useData("/locations");
  return <>
    <h2>Sơ đồ vị trí kho</h2>
    {can("manager") && <div className="card"><h3>Thêm vị trí</h3>
      <Form submit="Thêm" fields={[{ name: "code", label: "Mã vị trí" }, { name: "zone", label: "Khu" }, { name: "capacity", label: "Sức chứa", type: "number", min: 1, default: 1000 }]}
        onSubmit={async d => { const ok = await run(() => api("/locations", d), "Đã thêm vị trí"); if (ok) reload(); return ok; }} /></div>}
    {[...new Set(rows.map(r => r.zone))].map(z => <div className="card" key={z}><h3>Khu {z}</h3><div className="grid">
      {rows.filter(r => r.zone === z).map(r => <div className="cell" key={r.code}>
        <b>{r.code}</b> <span className="muted">{r.used}/{r.capacity}</span>
        <div className="bar"><i style={{ width: `${Math.min(100, r.used / r.capacity * 100)}%` }} /></div>
        <small>{r.items || "Trống"}</small>
      </div>)}
    </div></div>)}
  </>;
}