"use client";
import { useState } from "react";
import { api, Form, Table, useApp, useData } from "../ui";

export const ROLES = { admin: "Quản trị hệ thống", manager: "Quản lý kho", storekeeper: "Nhân viên thủ kho", purchaser: "Nhân viên mua hàng" };

export default function Users() {
  const { run } = useApp();
  const [rows, reload] = useData("/users");
  const [edit, setEdit] = useState(null);
  const roles = { name: "role", label: "Vai trò", options: Object.entries(ROLES), default: "storekeeper" };
  const fields = edit
    ? [{ name: "fullName", label: "Họ tên" }, roles, { name: "active", label: "Hoạt động", type: "checkbox" },
       { name: "password", label: "Mật khẩu mới (nếu đổi)", type: "password", required: false }]
    : [{ name: "username", label: "Tài khoản" }, { name: "fullName", label: "Họ tên" }, roles, { name: "password", label: "Mật khẩu", type: "password" }];
  return <>
    <h2>Người dùng</h2>
    <div className="card"><h3>{edit ? `Sửa ${edit.username}` : "Thêm người dùng"}</h3>
      <Form key={edit?.id ?? "new"} fields={fields} initial={edit || {}} submit="Lưu" onCancel={edit && (() => setEdit(null))}
        onSubmit={async d => {
          const ok = await run(() => api(edit ? `/users/${edit.id}` : "/users", d), "Đã lưu người dùng");
          if (ok) { setEdit(null); reload(); }
          return ok;
        }} /></div>
    <div className="card"><Table rows={rows} cols={[["Tài khoản", "username"], ["Họ tên", "full_name"], ["Vai trò", r => ROLES[r.role]],
      ["Trạng thái", r => r.active ? "Hoạt động" : "Đã khóa"],
      ["", r => <button className="alt" onClick={() => setEdit({ ...r, fullName: r.full_name })}>Sửa</button>]]} /></div>
  </>;
}
