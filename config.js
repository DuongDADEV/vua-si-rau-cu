/* Cấu hình kết nối dữ liệu.
   - Để GAS_URL trống (""): web chạy chế độ dùng thử với dữ liệu mẫu,
     dữ liệu nhập thêm chỉ lưu trong trình duyệt của người dùng.
   - Khi đã triển khai Google Apps Script (xem README.md), dán URL Web App
     vào GAS_URL và điền APP_TOKEN trùng với token đã đặt trong Script Properties.
   LƯU Ý: repo này công khai, token trong file này ai cũng xem được.
   Đây chỉ là mức bảo vệ cho bản dùng thử, không phải bảo mật thật. */
window.APP_CONFIG = {
  GAS_URL: "",
  APP_TOKEN: ""
};
