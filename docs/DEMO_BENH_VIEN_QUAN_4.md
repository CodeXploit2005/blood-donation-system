# Demo đồ án nhóm 8 tại Bệnh viện Quận 4

Hệ thống có một đơn vị tổ chức duy nhất là Bệnh viện Quận 4. Mỗi đợt có thời gian, địa điểm, chỉ tiêu riêng. Không có chức năng thêm/chọn bệnh viện khác.

## Khởi động

Chạy `npm run demo` từ thư mục gốc. Backend dùng cổng 5001; frontend thường ở http://localhost:5173 (xem URL trong terminal). MongoDB demo lưu riêng tại `server/.data/hospital-q4-demo`, không dùng Atlas đã cấu hình. Dừng bằng Ctrl+C sau demo.

Lần đầu cần MongoDB binary hoặc mạng để tải. Nếu binary 7.0.24 đã nằm trong `server/node_modules/.cache/mongodb-memory-server`, đặt `MONGOMS_SYSTEM_BINARY` trỏ đến tệp mongod đó trước khi chạy. Không xóa database đang sử dụng để chạy demo.

## Tài khoản database demo mới

| Vai trò | Email | Mật khẩu demo |
| --- | --- | --- |
| Quản trị viên | admin@blooddonation.vn | Admin@123456 |
| Nhân viên y tế | staff@blooddonation.vn | Staff@123456 |
| Người hiến mẫu | thuha@example.com | User@123456 |

Seed giữ tài khoản/mật khẩu đã tồn tại. Các tài khoản trên là dữ liệu đồ án cục bộ. Tự tạo người hiến mới để trình diễn từ đầu.

## Kịch bản trước cô

1. Admin tạo đợt đang mở, chỉ tiêu đủ lớn, thời gian bắt đầu trước hiện tại và kết thúc sau hiện tại. Đơn vị tổ chức chỉ đọc là Bệnh viện Quận 4.
2. Người hiến đăng ký tài khoản, chọn đợt, khai báo và gửi. Mở lịch sử, xuất trình QR.
3. Staff chọn đúng đợt, quét QR hoặc nhập mã. Chỉ xác nhận có mặt, chưa có lượng máu hiến.
4. Staff mở chi tiết, nhập kết luận khám. Tạm hoãn phải chặn ghi đã hiến; kết luận đủ điều kiện mới mở nhập kết quả.
5. Staff hoặc admin ghi số ml thực tế và nhóm máu xác nhận. Không mặc định thể tích hoặc dùng nhóm máu tự khai thay kết quả.
6. Người hiến xem kết quả cá nhân. Admin xem Dashboard, báo cáo và xuất CSV/XLSX, đối chiếu cùng số ml.
7. Thử QR lặp, đăng ký trùng, truy cập sai quyền và sửa kết quả thiếu lý do. Hệ thống phải chặn.

Camera trên public cần HTTPS; chuẩn bị nhập mã dự phòng. Dữ liệu trình diễn là dữ liệu giả lập.

## Kiểm tra trước khi nộp

- `npm run test:hospital`
- `npm run build:server`
- `npm --prefix client run typecheck`
- `npm run build:client`
- Thử camera thật, OTP email thật và bản public trên thiết bị thuyết trình.
- Nộp Word trong thư mục `output`, mở lại để kiểm tra mục lục và số trang.

GitHub: https://github.com/CodeXploit2005/blood-donation-system

Frontend: https://blood-donation-system-sepia.vercel.app/

Backend public: https://blood-donation-system-qt6m.onrender.com/api. Sau mỗi lần push, chờ hosting deploy xong và kiểm tra `/api/health`: `hospital` phải là Bệnh viện Quận 4, `database` là connected và `revision` khớp commit GitHub. Tài khoản trong bảng trên dành cho demo cục bộ, không mặc định dùng được trên public.

## Dữ liệu cũ

Database demo mới đã đúng phạm vi một bệnh viện. Với database cũ có nhiều organizer, xem trước bằng `npm --prefix server run migrate:hospital`. Sau khi xác định đúng database, dùng `npm --prefix server run migrate:hospital -- --apply`. Script sao lưu organizer trước khi đổi, giữ nguyên địa điểm/kết quả y tế. Không chạy seed để suy ra lại kết quả cũ.
