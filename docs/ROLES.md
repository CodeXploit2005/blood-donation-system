# Vai trò tại Bệnh viện Quận 4

Hệ thống chỉ phục vụ Bệnh viện Quận 4. Vai trò lưu trong API/MongoDB là `user`, `staff`, `admin`; Donor/Medical Staff là tên diễn giải trong báo cáo.

| Thao tác | user | staff | admin |
| --- | --- | --- | --- |
| Đăng ký và QR cá nhân | Có | Không | Không |
| Quản lý đợt và tài khoản | Không | Không | Có |
| Tra cứu đăng ký | Của mình | Có | Có |
| Quét QR, điểm danh, hoàn tác | Không | Có | Không |
| Nhập kết luận khám | Không | Có | Không |
| Ghi kết quả sau khám đủ điều kiện | Không | Có | Có |
| Sửa kết quả đã hiến | Không | Có, cần lý do | Có, cần lý do |
| Dashboard/xuất báo cáo | Không | Không | Có |
| Hủy trước tiếp nhận | Của mình | Không | Có |

Luồng: đăng ký → QR → có mặt → khám trực tiếp → ghi thể tích/nhóm máu thực tế → báo cáo. Quét QR không tự tạo kết quả hiến. Kết luận trực tuyến không thay khám trực tiếp.

Admin cấp quyền; tự đăng ký luôn là user. Ngừng hoạt động tài khoản giữ lịch sử và vô hiệu phiên cũ. Cache cá nhân tách theo userId và xóa khi đổi phiên.

Hướng dẫn: [DEMO_BENH_VIEN_QUAN_4.md](DEMO_BENH_VIEN_QUAN_4.md).
