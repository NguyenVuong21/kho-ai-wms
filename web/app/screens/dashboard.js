"use client";
import { Table, useData } from "../ui";

export const ALERT = { HET_HAN: ["Đã hết hạn", "bad"], CAN_HAN: ["Cận hạn", "warn"], SAP_HET: ["Sắp hết", "bad"], TON_DONG: ["Tồn đọng", "warn"] };

export default function Dashboard() {
  const [stock] = useData("/stock");
  const [alerts] = useData("/alerts");
  const [orders] = useData("/orders");
  const count = k => alerts.filter(a => a.kind === k).length;
  return <>
    <h2>Tổng quan</h2>
    <div className="stats">
      {[["SKU đang kinh doanh", stock.filter(s => s.active).length], ["Phiếu chờ duyệt", orders.filter(o => o.status === "PENDING").length],
        ["SKU sắp hết", count("SAP_HET")], ["Lô cận/hết hạn", count("CAN_HAN") + count("HET_HAN")], ["SKU tồn đọng", count("TON_DONG")]]
        .map(([t, v]) => <div className="stat" key={t}>{t}<b>{v}</b></div>)}
    </div>
    <div className="card"><h3>Cảnh báo</h3>
      <Table rows={alerts} empty="Không có cảnh báo" cols={[["Loại", a => <span className={"tag " + ALERT[a.kind][1]}>{ALERT[a.kind][0]}</span>],
        ["SKU", "sku"], ["Sản phẩm", "name"], ["Chi tiết", "detail"]]} />
    </div>
    <div className="card"><h3>Tồn kho theo SKU</h3>
      <Table rows={stock} cols={[["SKU", "sku"], ["Tên", "name"], ["Thực tế", "on_hand"], ["Đang về", "incoming"], ["Giữ chỗ", "reserved"],
        ["Khả dụng", s => <b>{s.on_hand + s.incoming - s.reserved}</b>], ["Đơn vị", "unit"]]} />
    </div>
  </>;
}
