"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, Ctx, Form } from "./ui";
import Dashboard from "./screens/dashboard";
import { Locations, Products, Suppliers } from "./screens/catalog";
import { History, Inbound, Outbound, Stocktake } from "./screens/warehouse";
import { Forecast, Orders } from "./screens/purchasing";
import Events from "./screens/events";
import Users, { ROLES } from "./screens/users";

const ALL = Object.keys(ROLES);

function Icon({ name, className = "" }) {
  const cls = "ico " + className;
  const p = { className: cls, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  switch (name) {
    case "brand":
      return <svg {...p}><path d="m7.5 4.27 9 5.15" /><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>;
    case "home":
      return <svg {...p}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>;
    case "products":
      return <svg {...p}><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" /><circle cx="7" cy="7" r="1.5" /></svg>;
    case "locations":
      return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></svg>;
    case "suppliers":
      return <svg {...p}><path d="M10 17h4V5H2v12h3" /><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" /><circle cx="7.5" cy="17.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /></svg>;
    case "in":
      return <svg {...p}><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>;
    case "out":
      return <svg {...p}><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M5 21h14" /></svg>;
    case "count":
      return <svg {...p}><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></svg>;
    case "forecast":
      return <svg {...p}><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" /><path d="M15 9h4v4" /></svg>;
    case "events":
      return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="m9 16 2 2 4-4" /></svg>;
    case "orders":
      return <svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h6" /></svg>;
    case "history":
      return <svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></svg>;
    case "users":
      return <svg {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case "key":
      return <svg {...p}><circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6M15.5 7.5l3 3" /></svg>;
    case "logout":
      return <svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>;
    case "menu":
      return <svg {...p}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
    case "ok":
      return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="m9 12 2 2 4-4" /></svg>;
    case "err":
      return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>;
    case "close":
      return <svg {...p}><path d="M18 6 6 18M6 6l12 12" /></svg>;
    case "shield":
      return <svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>;
    default:
      return null;
  }
}

// [key, label, Component, roles, group]
const SCREENS = [
  ["home", "Tổng quan", Dashboard, ALL, "Tổng quan"],
  ["products", "Sản phẩm", Products, ALL, "Danh mục & Kho"],
  ["locations", "Sơ đồ kho", Locations, ALL, "Danh mục & Kho"],
  ["suppliers", "Nhà cung cấp", Suppliers, ["admin", "manager", "purchaser"], "Danh mục & Kho"],
  ["in", "Nhập kho", Inbound, ["admin", "manager", "storekeeper"], "Nghiệp vụ kho"],
  ["out", "Xuất kho", Outbound, ["admin", "manager", "storekeeper"], "Nghiệp vụ kho"],
  ["count", "Kiểm kê", Stocktake, ["admin", "manager", "storekeeper"], "Nghiệp vụ kho"],
  ["history", "Lịch sử", History, ALL, "Nghiệp vụ kho"],
  ["forecast", "Dự báo & Auto-PO", Forecast, ["manager", "purchaser"], "AI & Mua hàng"],
  ["events", "Dự báo dịp lễ", Events, ["manager", "purchaser"], "AI & Mua hàng"],
  ["orders", "Đơn đặt hàng", Orders, ALL, "AI & Mua hàng"],
  ["users", "Người dùng", Users, ["admin"], "Hệ thống"],
];

const GROUPS = ["Tổng quan", "Danh mục & Kho", "Nghiệp vụ kho", "AI & Mua hàng", "Hệ thống"];

function getInitials(name) {
  const parts = (name || "U").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Home() {
  const [user, setUser] = useState(undefined);
  const [page, setPage] = useState("home");
  const [toast, setToast] = useState(null);
  const [changing, setChanging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const fail = useCallback(text => setToast({ text, err: true }), []);
  const run = useCallback(
    async (fn, ok) => {
      try {
        setToast(null);
        await fn();
        if (ok) setToast({ text: ok });
        return true;
      } catch (e) {
        fail(e.message);
        return false;
      }
    },
    [fail]
  );

  const ctx = useMemo(
    () => ({ user, run, fail, can: (...r) => r.includes(user?.role) }),
    [user, run, fail]
  );

  useEffect(() => {
    fetch("/api/me")
      .then(r => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(t);
    }
  }, [toast]);

  const note = toast && (
    <div className={"toast" + (toast.err ? " err" : "")} role="status">
      <Icon name={toast.err ? "err" : "ok"} />
      <span>{toast.text}</span>
      <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="Đóng thông báo">
        <Icon name="close" className="ico-sm" />
      </button>
    </div>
  );

  if (user === undefined) return null;

  if (!user) {
    return (
      <Ctx.Provider value={ctx}>
        <div className="login-page">
          <aside className="login-hero">
            <div className="hero-inner">
              <div className="hero-brand">
                <div className="brand-mark">
                  <Icon name="brand" className="ico-lg" />
                </div>
                <strong>Smart WMS</strong>
              </div>
              <div className="hero-pill">AI Demand Forecasting &amp; Auto-PO</div>
              <h2>Hệ thống quản lý kho tích hợp AI dự báo nhu cầu</h2>
              <p className="hero-desc">
                Quản lý tồn kho tập trung, tối ưu mức dự trữ an toàn và tự động đề xuất đơn đặt hàng theo biến động nhu cầu thực tế.
              </p>
              <ul className="hero-features">
                <li>
                  <div className="hero-feat-ico"><Icon name="forecast" /></div>
                  <div>
                    <strong>Dự báo nhu cầu theo chu kỳ 7 / 14 / 30 ngày</strong>
                    <span>Phân tích xu hướng ngày, cuối tuần và sự kiện khuyến mãi</span>
                  </div>
                </li>
                <li>
                  <div className="hero-feat-ico"><Icon name="orders" /></div>
                  <div>
                    <strong>Tính toán SS, ROP &amp; Auto-PO có kiểm soát</strong>
                    <span>Sinh phiếu đề xuất ở trạng thái chờ duyệt trước khi đặt hàng</span>
                  </div>
                </li>
                <li>
                  <div className="hero-feat-ico"><Icon name="shield" /></div>
                  <div>
                    <strong>Phân quyền 4 vai trò &amp; xuất kho FIFO / FEFO</strong>
                    <span>Kiểm soát chặt chẽ luồng nhập, xuất, kiểm kê và lịch sử thao tác</span>
                  </div>
                </li>
              </ul>
            </div>
            <div className="hero-foot">Nền tảng quản trị kho vận · ASP.NET Core · FastAPI · PostgreSQL · Next.js</div>
          </aside>

          <section className="login-panel">
            <div className="login-card">
              <div className="login-head">
                <h2>Đăng nhập hệ thống</h2>
                <p>Nhập tài khoản của bạn để truy cập bảng điều khiển kho.</p>
              </div>
              <Form
                layout="stack"
                submit="Đăng nhập"
                fields={[
                  { name: "username", label: "Tài khoản", placeholder: "Nhập tên đăng nhập" },
                  { name: "password", label: "Mật khẩu", type: "password", placeholder: "Nhập mật khẩu" },
                ]}
                onSubmit={d =>
                  run(async () => {
                    setUser(await api("/login", d));
                    setPage("home");
                  })
                }
              />
              <div className="login-note">Sử dụng tài khoản nội bộ do Quản trị viên cấp.</div>
            </div>
          </section>
        </div>
        {note}
      </Ctx.Provider>
    );
  }

  const allowed = SCREENS.filter(s => s[3].includes(user.role));
  const current = allowed.find(s => s[0] === page) || allowed[0];
  const Screen = current[2];

  const selectPage = k => {
    setPage(k);
    setChanging(false);
    setMenuOpen(false);
  };

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <div className={"backdrop" + (menuOpen ? " open" : "")} onClick={() => setMenuOpen(false)} />

        <nav className={"sidebar" + (menuOpen ? " open" : "")}>
          <div className="brand">
            <div className="brand-mark">
              <Icon name="brand" />
            </div>
            <div className="brand-text">
              <h1>Smart WMS</h1>
              <span>Quản lý kho AI</span>
            </div>
          </div>

          <div className="nav-groups">
            {GROUPS.map(group => {
              const items = allowed.filter(s => s[4] === group);
              if (!items.length) return null;
              return (
                <div className="nav-group" key={group}>
                  <div className="nav-group-label">{group}</div>
                  {items.map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={"nav-item" + (k === current[0] && !changing ? " on" : "")}
                      onClick={() => selectPage(k)}
                    >
                      <Icon name={k} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>

          <div className="me-card">
            <div className="me-info">
              <div className="avatar">{getInitials(user.full_name)}</div>
              <div className="me-meta">
                <div className="me-name">{user.full_name}</div>
                <div className="me-role">{ROLES[user.role]}</div>
              </div>
            </div>
            <div className="me-actions">
              <button type="button" onClick={() => { setChanging(!changing); setMenuOpen(false); }}>
                <Icon name="key" className="ico-sm" />
                <span>Mật khẩu</span>
              </button>
              <button
                type="button"
                className="logout"
                onClick={() =>
                  run(async () => {
                    await api("/logout", {});
                    setUser(null);
                  })
                }
              >
                <Icon name="logout" className="ico-sm" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </nav>

        <div className="content-wrap">
          <header className="topbar">
            <div className="topbar-left">
              <button type="button" className="menu-btn" onClick={() => setMenuOpen(true)} aria-label="Mở menu">
                <Icon name="menu" />
              </button>
              <div className="crumb">
                <span>Smart WMS</span>
                <span>/</span>
                <strong>{changing ? "Đổi mật khẩu" : current[1]}</strong>
              </div>
            </div>
            <div className="topbar-right">
              <span className="role-chip">{ROLES[user.role]}</span>
            </div>
          </header>

          <main>
            {changing ? (
              <div className="card narrow-card">
                <h3>Đổi mật khẩu</h3>
                <Form
                  layout="stack"
                  submit="Lưu thay đổi"
                  onCancel={() => setChanging(false)}
                  fields={[
                    { name: "current", label: "Mật khẩu hiện tại", type: "password", placeholder: "Nhập mật khẩu hiện tại" },
                    { name: "next", label: "Mật khẩu mới", type: "password", placeholder: "Nhập mật khẩu mới" },
                  ]}
                  onSubmit={async d => {
                    const ok = await run(() => api("/password", d), "Đã đổi mật khẩu");
                    if (ok) setChanging(false);
                    return ok;
                  }}
                />
              </div>
            ) : (
              <Screen />
            )}
          </main>
        </div>
      </div>
      {note}
    </Ctx.Provider>
  );
}