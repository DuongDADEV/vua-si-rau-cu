/* Cấu hình đăng nhập đơn giản + kết nối dữ liệu.
   ĐỔI MẬT KHẨU: sửa LOGIN_PASSWORD bên dưới rồi đẩy lại web.
   Đây là khoá cửa cơ bản chặn người lạ có link, không phải bảo mật thật
   (mật khẩu nằm trong mã trang, người rành kỹ thuật xem được).
   - Để GAS_URL trống (""): web chạy chế độ dùng thử với dữ liệu mẫu,
     dữ liệu nhập thêm chỉ lưu trong trình duyệt của người dùng.
   - Khi đã triển khai Google Apps Script (xem README.md), dán URL Web App
     vào GAS_URL và điền APP_TOKEN trùng với token đã đặt trong Script Properties.
   LƯU Ý: repo này công khai, token trong file này ai cũng xem được.
   Đây chỉ là mức bảo vệ cho bản dùng thử, không phải bảo mật thật. */
window.APP_CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycby8m39s6yzAL2I859QFCSOTMo--vOqVieV07IxqXI4MDpj1FJqZxMVJ7LrpJVNQ93EWtg/exec",
  APP_TOKEN: "09092b64d57b814fdddd8802",
  LOGIN_USERNAME: "admin",
  LOGIN_PASSWORD: "vua-si-2026"
};
