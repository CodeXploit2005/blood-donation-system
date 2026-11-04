# Nhịp Sống — Hiến máu nhân đạo tại Bệnh viện Quận 4

Ứng dụng Web của nhóm 8 phục vụ một đơn vị tổ chức duy nhất là **Bệnh viện Quận 4**. Có ba vai trò: `user` (người hiến), `staff` (tiếp nhận/y tế), `admin` (quản trị). Địa điểm và lịch có thể khác nhau theo đợt; đơn vị tổ chức được cố định trong form, API và schema.

## Chạy và demo

```bash
npm run install:all
npm run demo
```

Demo dùng MongoDB riêng, lưu bền vững tại `server/.data/hospital-q4-demo`; backend cổng 5001, frontend thường cổng 5173. Lần đầu cần binary MongoDB 7.0.24. Có thể đặt `MONGOMS_SYSTEM_BINARY` trỏ tới binary đã có. Dùng URL Vite in trong terminal nếu cổng 5173 bận.

Chạy với MongoDB đã cấu hình: `npm run dev`. Chạy database phát triển riêng cũ: `npm run dev:local`. Hai chế độ này dùng dữ liệu khác với `npm run demo`. Không bật tự chuyển database khi kết nối thật lỗi.

| Vai trò demo mới | Email | Mật khẩu demo |
| --- | --- | --- |
| admin | admin@blooddonation.vn | Admin@123456 |
| staff | staff@blooddonation.vn | Staff@123456 |
| user | thuha@example.com | User@123456 |

Seed giữ nguyên tài khoản/mật khẩu đã tồn tại. Đây là tài khoản của database demo mới, không phải tài khoản production.

Kịch bản chi tiết: [docs/DEMO_BENH_VIEN_QUAN_4.md](docs/DEMO_BENH_VIEN_QUAN_4.md).

## Luồng nghiệp vụ

1. Admin tạo đợt hiến của Bệnh viện Quận 4.
2. User đăng ký, khai báo sức khỏe ban đầu và nhận QR.
3. Staff quét QR/nhập mã để xác nhận có mặt.
4. Staff khám trực tiếp và lưu kết luận.
5. Staff hoặc admin nhập thể tích/nhóm máu thực tế sau kết luận đủ điều kiện.
6. User xem kết quả cá nhân; admin xem Dashboard và xuất CSV/XLSX.

Quét QR không tự ghi đã hiến. Kết quả sàng lọc trực tuyến không thay kết luận khám. Sửa kết quả đã hiến cần lý do và có nhật ký trước/sau. Admin không quét QR hoặc nhập kết luận khám. Quyền chi tiết: [docs/ROLES.md](docs/ROLES.md).

## Công nghệ và cấu trúc

- Frontend: React 18, Vite, TypeScript, Tailwind CSS, React Query.
- Backend: Node.js, Express, TypeScript.
- Database: MongoDB.
- Xác thực: JWT, bcryptjs; OTP qua EmailJS/SMTP theo cấu hình backend.
- QR: qrcode, qrcode.react, html5-qrcode. Báo cáo: CSV, ExcelJS.

Backend chính chạy từ `server/src/server.ts`. `server/src` gồm models, routes, middleware, controllers, services và utils; build ra `server/dist`. Các thư mục placeholder ngoài `server/src` không thuộc bản chạy. Frontend chính ở `client/src`.

Collection hiện tại do Mongoose ánh xạ: `users`, `blooddonationevents`, `registrations`. Không có collection bệnh viện. Khóa ghép userId/eventId duy nhất; đăng ký lại khôi phục đơn đã hủy. Đăng ký giữ chỗ nguyên tử, hủy lặp không làm giảm bộ đếm nhiều lần. Schema chi tiết trong model và báo cáo Word.

## Kiểm tra

```bash
npm run test:hospital
npm run build:server
npm --prefix client run typecheck
npm run build:client
```

Kiểm thử HTTP dùng MongoDB tạm, không dùng database thật. Bao gồm xác thực/quyền, organizer cố định, đăng ký đồng thời, hủy lặp/đăng ký lại, riêng tư dữ liệu, tiếp nhận, khám, ghi/sửa kết quả và đồng bộ báo cáo. Các script hồi quy ở `server/scripts` kiểm tra thêm kết quả/CSV, hoàn tác, trạng thái đợt và vô hiệu tài khoản.

Camera/email thật, tải lớn, backup/restore và hosting cần được thử riêng. Bộ đếm đối chiếu trước lúc mở API phục vụ bản demo một tiến trình; cần cơ chế giao dịch/phục hồi phù hợp khi chạy nhiều tiến trình hoặc xử lý việc tiến trình dừng giữa chừng.

## Dữ liệu cũ

Không chạy seed để suy ra thể tích hoặc nhóm máu chưa được xác nhận. Script chuyển organizer cũ: `npm --prefix server run migrate:hospital` chỉ xem trước. Thêm `-- --apply` sau khi kiểm tra đúng database để lưu backup rồi đổi organizer; địa điểm và kết quả y tế được giữ nguyên. Script này chưa được chạy trên database production.

## Triển khai

GitHub: https://github.com/CodeXploit2005/blood-donation-system

Frontend nhóm cung cấp: https://blood-donation-system-sepia.vercel.app/

Vercel build frontend từ `client`, đầu ra `dist`. Cần backend HTTPS riêng và biến `VITE_API_URL` trỏ đến `/api`; Vite proxy chỉ phục vụ local. Biến backend chính: `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `NODE_ENV`. Giữ `.env` và `.data` ngoài Git. Chi tiết: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Sau mỗi lần push, kiểm tra deployment Vercel và backend Render. API `/api/health` trả `hospital`, trạng thái kết nối database và `revision` để đối chiếu đúng commit. Báo cáo Word theo mẫu giảng viên nằm trong thư mục `output` cục bộ và thư mục Drive của nhóm.
