"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export async function api(path, body) {
  const r = await fetch(
    "/api" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
  );
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && path !== "/login") location.reload();
    throw new Error(data?.error || (r.status === 403 ? "Bạn không có quyền thực hiện" : `Lỗi ${r.status}`));
  }
  return data;
}

export const Ctx = createContext(null);
/** user, can(...roles), run(fn, thongBaoThanhCong) */
export const useApp = () => useContext(Ctx);

/** Tải danh sách; reload() để tải lại. */
export function useData(path) {
  const [data, setData] = useState([]);
  const { fail } = useApp();
  const reload = useCallback(
    () => (path ? api(path).then(setData).catch(e => fail(e.message)) : setData([])),
    [path, fail]
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return [data, reload];
}

export function Table({ cols, rows, empty = "Chưa có dữ liệu" }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {cols.map(c => (
              <th key={c[0]}>{c[0]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr key={r.id ?? r.code ?? i}>
                {cols.map(c => (
                  <td key={c[0]}>{typeof c[1] === "function" ? c[1](r) : r[c[1]]}</td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={cols.length} className="empty-cell">
                <div className="empty-state">
                  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                    <path d="m3.3 7 8.7 5 8.7-5" />
                    <path d="M12 22V12" />
                  </svg>
                  <span>{empty}</span>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** fields: {name,label,type,options:[[value,text]],required,default,placeholder,min,step,number} */
export function Form({ fields, initial = {}, submit, onSubmit, onCancel, layout }) {
  const [busy, setBusy] = useState(false);

  return (
    <form
      className={"form" + (layout === "stack" ? " form-stack" : "")}
      onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const data = new FormData(form);
        const out = {};
        for (const f of fields) {
          const v = data.get(f.name);
          out[f.name] =
            f.type === "checkbox" ? v !== null : f.number || f.type === "number" ? Number(v) : v === "" ? null : v;
        }
        setBusy(true);
        try {
          if ((await onSubmit(out)) && !initial.id) form.reset();
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map(f => (
        <label key={f.name}>
          {f.label}
          {f.options ? (
            <select name={f.name} defaultValue={initial[f.name] ?? f.default}>
              {f.options.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          ) : f.type === "checkbox" ? (
            <input name={f.name} type="checkbox" defaultChecked={initial[f.name]} />
          ) : (
            <input
              name={f.name}
              type={f.type || "text"}
              placeholder={f.placeholder}
              required={f.required !== false}
              min={f.min}
              step={f.step}
              defaultValue={initial[f.name] ?? f.default}
            />
          )}
        </label>
      ))}
      <div className="form-actions">
        <button disabled={busy}>{busy ? "Đang xử lý..." : submit}</button>
        {onCancel && (
          <button type="button" className="alt" onClick={onCancel} disabled={busy}>
            Hủy
          </button>
        )}
      </div>
    </form>
  );
}

const STATUS = {
  PENDING: ["Chờ duyệt", "warn"],
  APPROVED: ["Đã duyệt", "ok"],
  RECEIVED: ["Đã nhận", "ok"],
  REJECTED: ["Từ chối", "bad"],
  RESERVED: ["Đã giữ chỗ", "warn"],
  SHIPPED: ["Đã xuất", "ok"],
  CANCELLED: ["Đã hủy", "bad"],
  COUNTING: ["Đang kiểm", "warn"],
};

export const Tag = ({ s }) => <span className={"tag " + (STATUS[s]?.[1] || "")}>{STATUS[s]?.[0] || s}</span>;