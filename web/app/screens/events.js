"use client";
import { useState } from "react";
import { api, Table, useApp, useData } from "../ui";

export default function Events() {
  const { run } = useApp();
  const [events] = useData("/events");
  const [date, setDate] = useState("");
  const [model, setModel] = useState("xgboost");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setResult(null);
    await run(async () => setResult(await api(`/event-forecast?date=${date || events[0].date}&model=${model}`, {})));
    setBusy(false);
  };
  const max = Math.max(1, ...(result?.items.map(i => i.demand) || []));
  return <>
    <h2>Dự báo dịp lễ</h2>
    <div className="card form">
      <label>Dịp sắp tới<select value={date} onChange={e => { setDate(e.target.value); setResult(null); }}>
        {events.map(e => <option key={e.date} value={e.date}>{e.name}</option>)}</select></label>
      <label>Mô hình<select value={model} onChange={e => { setModel(e.target.value); setResult(null); }}>
        <option value="xgboost">XGBoost</option><option value="prophet">Meta Prophet</option>
        <option value="moving_average">Trung bình trượt</option></select></label>
      <button disabled={busy || !events.length} onClick={submit}>{busy ? "Đang tính..." : "Xem dự báo"}</button>
    </div>
    {result && <div className="card">
      <h3>{result.name}: hàng bán chạy dự kiến từ {result.from} đến {result.to}</h3>
      {result.daysAhead > 60 && <p className="tag warn">Còn {result.daysAhead} ngày, dự báo xa nên độ tin cậy thấp</p>}
      <Table rows={result.items} cols={[
        ["Hạng", r => result.items.indexOf(r) + 1], ["SKU", "sku"], ["Sản phẩm", "name"],
        ["Nhu cầu dự báo", r => <div style={{ minWidth: 130 }}><b>{r.demand}</b> {r.unit}
          <div className="bar"><i style={{ width: `${r.demand / max * 100}%` }} /></div></div>],
        ["So ngày thường", r => r.uplift == null ? "" : `${r.uplift > 0 ? "+" : ""}${r.uplift}%`],
        ["Khả dụng", "available"], ["Cần nhập thêm", r => <b>{r.need}</b>],
        ["Hạn đặt hàng", r => !r.need ? "Đủ hàng" : r.late ? <span className="tag bad">Đặt ngay</span> : r.order_by]]} />
      <p className="muted">Cần nhập thêm = nhu cầu dự báo từ hôm nay đến hết dịp + SS - Tồn khả dụng. Bảng này chỉ để tham khảo, không tự tạo phiếu.</p>
      {result.skipped.length > 0 && <p className="muted">Chưa đủ dữ liệu: {result.skipped.join(", ")}</p>}
    </div>}
  </>;
}
