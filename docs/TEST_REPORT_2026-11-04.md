# Kiểm thử hệ thống Bệnh viện Quận 4 ngày 04/11/2026

Phạm vi một bệnh viện, ba vai trò user/staff/admin. Các ca ghi dữ liệu dùng MongoDB tạm hoặc database demo riêng, không tạo hồ sơ hiến thử trên database public.

Đã đạt:

- `npm run test:hospital`: HTTP thực, xác thực/quyền, organizer cố định, chỉ tiêu đồng thời, hủy lặp/đăng ký lại, riêng tư lịch sử, QR, khám trực tiếp, ghi/sửa kết quả và báo cáo.
- `check-donation-sync.ts`, `check-review-fixes.ts`, `check-event-results.ts`: đồng bộ ml/nhóm máu, CSV, hoàn tác, điều chỉnh có lý do, vô hiệu phiên và thời hạn đợt.
- `scripts/verify-demo-ui.cjs`: Chrome headless, admin đăng nhập/tạo đợt; người hiến tạo tài khoản/gửi biểu mẫu/nhận QR; staff nhập mã/xác nhận có mặt/khám/ghi 350 ml A+; lịch sử người hiến và báo cáo admin cùng kết quả. Không có pageerror. Nhóm máu tự khai O+ không được chọn sẵn làm nhóm xác nhận.
- Build TypeScript backend, typecheck và build Vite frontend. Còn cảnh báo kích thước bundle.
- Migration organizer đã đối chiếu đúng 10 ID đợt giữa database cấu hình và API public, lưu backup trong `server/.data/migration-backups`, đổi 10/10 organizer thành Bệnh viện Quận 4. Không sửa địa điểm hoặc kết quả y tế.

Kiểm thử UI cần Chrome, Playwright và demo đang chạy (`npm run demo`). Có thể đặt `CODEX_ARTIFACT_NODE_MODULES` trỏ tới thư mục chứa Playwright. `UI_BASE_URL`/`UI_API_URL` chỉ chấp nhận localhost.

Giới hạn: chưa đo tải lớn, chưa thử camera vật lý/OTP email thật hoặc backup/restore đầy đủ. Kiểm thử cục bộ không thay thế xác minh deployment public; kiểm tra commit qua `revision` trong `/api/health` sau khi hosting deploy.
