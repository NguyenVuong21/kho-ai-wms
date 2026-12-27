# Hệ thống quản lý kho tích hợp AI dự báo nhu cầu

## Chạy bằng Docker (khuyến nghị)
1. Mở Docker Desktop, chờ "Engine running".
2. Mở thư mục này trong VS Code, nhấn Ctrl+Shift+B (hoặc gõ `docker compose up --build`).
3. Mở http://localhost:3000

Nếu đang chạy bản cũ, dừng nó trước (Ctrl+C, rồi `docker compose down` trong thư mục cũ).
Làm lại dữ liệu từ đầu: `docker compose down -v`.

## Tài khoản demo (mật khẩu 123456, đổi khi dùng thật)
admin, manager, storekeeper, purchaser

## Cấu trúc
    db/          PostgreSQL: bảng, hàm nghiệp vụ, dữ liệu mẫu, test
    backend/     ASP.NET Core Web API (xác thực, phân quyền, Auto-PO định kỳ)
    ai-service/  FastAPI: Moving Average, Prophet, XGBoost; evaluate.py
    web/         Next.js
    docs/        Hướng dẫn sử dụng, Test Case
    tests/e2e.py Kiểm thử API toàn hệ thống (thêm dữ liệu vào CSDL; chạy trên CSDL mới, sau đó down -v)

## Dữ liệu Kaggle
Tải train.csv của "Store Item Demand Forecasting Challenge", đặt vào thư mục này.

Đánh giá mô hình (kết quả ghi ra ket_qua.csv):

    docker compose run --rm -v "${PWD}:/data" ai python evaluate.py /data/train.csv --out /data/ket_qua.csv

Nạp vào hệ thống để demo (PowerShell):

    docker compose cp train.csv db:/tmp/train.csv
    docker compose cp db/import_kaggle.sql db:/tmp/import_kaggle.sql
    docker compose exec -w /tmp db psql -U postgres -d wms -f import_kaggle.sql

## Chạy không dùng Docker
Cần .NET 8, Node 22, Python 3.12, PostgreSQL 16. Nạp db/01, 02, 03 vào CSDL wms
(PowerShell: đặt $env:PGCLIENTENCODING="UTF8" trước). Mở 3 terminal:

    cd ai-service; pip install -r requirements.txt; uvicorn main:app --port 8000
    cd backend; $env:Db="Host=localhost;Username=postgres;Password=...;Database=wms"; $env:AiUrl="http://localhost:8000"; dotnet run --urls http://localhost:5000
    cd web; npm install; npm run dev

## Quy ước nghiệp vụ
- Dự báo dịp lễ: cửa sổ mua sắm 14 ngày trước Tết Nguyên đán, 7 ngày trước dịp khác. Dữ liệu mẫu có hiệu ứng lễ, Tết là giả định mô phỏng.
- SS, ROP, Q_order theo đúng đề cương. σ_d là độ lệch chuẩn sai số dự báo trên đoạn kiểm chứng cuối (tối đa 28 ngày).
- Tồn khả dụng không tính lô đã hết hạn.
- Mỗi SKU chỉ có một phiếu Chờ duyệt.
- Auto-PO tự rà soát sau khi khởi động 30 giây và mỗi 24 giờ (XGBoost, T=14); có thể chạy tay.
- Cảnh báo tồn đọng: tồn > 2 × (nhu cầu dự báo T ngày + SS). Cận hạn: trong 30 ngày.
