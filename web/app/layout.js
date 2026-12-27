import "./globals.css";

export const metadata = {
  title: "Smart WMS — Quản lý kho tích hợp AI",
  description: "Hệ thống quản lý kho thông minh tích hợp AI dự báo nhu cầu và đề xuất Auto-PO",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function Layout({ children }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}