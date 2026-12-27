# Test Case

Tự động: `db/test.sql` (SQL), `ai-service` (pytest), `tests/e2e.py` (e2e).

Kết quả ngày 26/12/2026 trên môi trường phát triển. Backend khi đó dùng lớp thay thế Npgsql, **cần chạy lại trên Docker** trước khi đưa vào báo cáo.

| Mã | Tình huống | Kết quả mong đợi | Kiểm bằng | Kết quả |
|---|---|---|---|---|
| TC01 | Đăng nhập, đọc dữ liệu các màn hình | API trả 200 | e2e | Đạt |
| TC02 | Quản lý kho gọi chức năng quản trị người dùng | 403 | e2e | Đạt |
| TC03 | Tạo trùng tài khoản | 400, báo đã tồn tại | e2e | Đạt |
| TC04 | Khóa tài khoản đang đăng nhập | Phiên bị từ chối (401) | e2e | Đạt |
| TC05 | Thêm/sửa nhà cung cấp, sản phẩm, vị trí | Lưu thành công | e2e | Đạt |
| TC06 | Thủ kho thêm sản phẩm | 403 | e2e | Đạt |
| TC07 | Nhập vượt sức chứa | Bị từ chối | SQL, e2e | Đạt |
| TC08 | Xuất 40 khi có lô 30 (hạn sớm) và 50 | Lô 1 còn 0, lô 2 còn 40 | SQL | Đạt |
| TC09 | Giữ chỗ vượt tồn | Bị từ chối | SQL | Đạt |
| TC10 | Xuất một đơn hai lần | Lần 2 bị từ chối | e2e | Đạt |
| TC11 | Hủy đơn đã giữ chỗ | Thành công | e2e | Đạt |
| TC12 | Duyệt kiểm kê khi chưa đếm đủ | Bị từ chối | SQL | Đạt |
| TC13 | Thủ kho duyệt kiểm kê | 403 | e2e | Đạt |
| TC14 | Duyệt kiểm kê có chênh lệch | Tồn được điều chỉnh | SQL, e2e | Đạt |
| TC15 | D=10/ngày, σ=4, L=5, T=14, khả dụng 40 | SS=14.76, ROP=64.76, Q=115 | SQL | Đạt |
| TC16 | Chạy Auto-PO hai lần | Không sinh phiếu trùng | SQL | Đạt |
| TC17 | Duyệt phiếu rồi nhận hàng | Đang về tăng, sau đó tồn tăng | SQL, e2e | Đạt |
| TC18 | Lô đã hết hạn | Có cảnh báo | SQL | Đạt |
| TC19 | Dự báo bằng Prophet, XGBoost | Đủ số ngày, không âm | pytest, e2e | Đạt |
| TC20 | Dữ liệu ngắn | Dùng Moving Average | pytest | Đạt |
| TC21 | sMAPE khi doanh số bằng 0 | Không lỗi chia 0 | pytest | Đạt |
| TC22 | Đổi mật khẩu | Thành công | e2e | Đạt |
| TC23 | Danh sách dịp lễ tính từ 26/12/2026 | Tết Dương lịch, Tết Nguyên đán, 30/4 | pytest | Đạt |
