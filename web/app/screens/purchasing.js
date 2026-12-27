"use client";
import { useState } from "react";
import { api, Table, Tag, useApp, useData } from "../ui";

const MODELS = [["xgboost", "XGBoost"], ["prophet", "Meta Prophet"], ["moving_average", "Trung bình trượt"]];

function Chart({ history, forecast }) {
  const all = [...history, ...forecast], max = Math.max(...all, 1), W = 800, H = 240;
  const x = i => 40 + i * (W - 50) / Math.max(all.length - 1, 1), y = v => H - 24 - v / max * (H - 40);
  const line = (vals, from) => vals.map((v, i) => `${x(from + i)},${y(v)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Nhu cầu lịch sử và dự báo">
    {[0, 0.5, 1].map(t => <g key={t}><line x1="40" x2={W - 10} y1={y(max * t)} y2={y(max * t)} stroke="#e3e8ef" />
      <text x="4" y={y(max * t) + 4} fontSize="11" fill="#5c6779">{Math.round(max * t)}</text></g>)}
    <polyline points={line(history, 0)} fill="none" stroke="#64748b" strokeWidth="1.5" />
    <polyline points={line(forecast, history.length)} fill="none" stroke="#e8590c" strokeWidth="2.5" />
    <text x="40" y={H - 6} fontSize="11" fill="#64748b">Thực tế {history.length} ngày</text>
    <text x={W - 10} y={H - 6} fontSize="11" fill="#e8590c" textAnchor="end">Dự báo {forecast.length} ngày</text>
  </svg>;
}

export function Forecast() {
  const { can, run } = useApp();
  const [stock] = useData("/stock");
  const [id, setId] = useState("");
  const [horizon, setHorizon] = useState(14);
  const [model, setModel] = useState("xgboost");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const active = stock.filter(s => s.active);
  const call = sid => api(`/forecast/${sid}?horizon=${horizon}&model=${model}`, {});
  const one = async () => {
    const sid = id || active[0]?.id;
    setBusy(true);
    await run(async () => setResult({ ...(await call(sid)), sku: active.find(s => s.id === +sid)?.sku, horizon }));
    setBusy(false);
  };
  const all = async () => {
    setBusy(true);
    let made = 0;
    const ok = await run(async () => { for (const s of active) if ((await call(s.id)).po_id) made++; });
    if (ok) await run(async () => {}, `Đã rà soát ${active.length} SKU, tạo ${made} phiếu Chờ duyệt`);
    setBusy(false);
  };
  if (!can("manager", "purchaser")) return <p>Bạn không có quyền chạy dự báo.</p>;
  return <>
    <h2>Dự báo nhu cầu & Auto-PO</h2>
    <div className="card form">
      <label>Sản phẩm<select value={id} onChange={e => setId(e.target.value)}>{active.map(s => <option key={s.id} value={s.id}>{s.sku} - {s.name}</option>)}</select></label>
      <label>Chu kỳ T<select value={horizon} onChange={e => setHorizon(+e.target.value)}>{[7, 14, 30].map(t => <option key={t} value={t}>{t} ngày</option>)}</select></label>
      <label>Mô hình<select value={model} onChange={e => setModel(e.target.value)}>{MODELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <button disabled={busy || !active.length} onClick={one}>{busy ? "Đang tính..." : "Dự báo SKU này"}</button>
      <button className="alt" disabled={busy || !active.length} onClick={all}>Rà soát tất cả SKU</button>
    </div>
    {result && <>
      <div className="stats">{[["Tồn khả dụng", result.available], ["SS", result.ss], ["ROP", result.rop], ["Q_order", result.q_order]]
        .map(([t, v]) => <div className="stat" key={t}>{t}<b>{v}</b></div>)}</div>
      <div className="card"><h3>{result.sku} - {MODELS.find(m => m[0] === result.model)?.[1]}</h3>
        <p>{result.po_id ? `Đã tạo phiếu #${result.po_id} Chờ duyệt.`
          : result.available <= result.rop ? "Đã chạm ROP, SKU này đang có phiếu Chờ duyệt." : "Tồn khả dụng còn trên ROP, không tạo phiếu."}
          {result.available <= result.rop && result.q_order === 0 && " Lưu ý: Q_order = 0 vì chu kỳ T ngắn hơn nhu cầu trong Lead Time."}</p>
        <Chart history={result.history.map(h => h.qty)} forecast={result.forecast.slice(0, result.horizon)} />
      </div></>}
  </>;
}

export function Orders() {
  const { can, run } = useApp();
  const [rows, reload] = useData("/orders");
  const [locations] = useData("/locations");
  const approve = can("manager", "purchaser"), receive = can("manager", "storekeeper");
  const act = async (path, body, msg) => { if (await run(() => api(path, body), msg)) reload(); };
  const form = fn => e => { e.preventDefault(); fn(Object.fromEntries(new FormData(e.currentTarget))); };
  return <>
    <h2>Đơn đặt hàng</h2>
    <div className="card"><Table rows={rows} cols={[["#", "id"], ["Ngày", "created"], ["SKU", "sku"], ["Nhà cung cấp", "supplier"],
      ["Gợi ý", "suggested_qty"], ["SL đặt", "qty"], ["SS", "ss"], ["ROP", "rop"], ["T", "horizon"], ["Trạng thái", o => <Tag s={o.status} />],
      ["Thao tác", o => <>
        {o.status === "PENDING" && approve && <form className="inline" onSubmit={form(d => act(`/orders/${o.id}/approve`, { qty: +d.qty }, "Đã duyệt đơn"))}>
          <input name="qty" type="number" min="1" required defaultValue={o.qty || ""} style={{ width: 90 }} /><button>Xác nhận duyệt</button>
          <button type="button" className="danger" onClick={() => act(`/orders/${o.id}/reject`, {}, "Đã từ chối phiếu")}>Từ chối</button></form>}
        {o.status === "APPROVED" && receive && <form className="inline" onSubmit={form(d => act(`/orders/${o.id}/receive`, { location: d.location, expiry: d.expiry || null }, "Đã nhận hàng"))}>
          <select name="location">{locations.map(l => <option key={l.code} value={l.code}>{l.code} (còn {l.capacity - l.used})</option>)}</select>
          <input name="expiry" type="date" title="Hạn dùng" /><button>Nhận hàng</button></form>}
      </>]]} /></div>
  </>;
}
