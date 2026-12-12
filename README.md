# Quản lý vựa sỉ rau củ

Web quản lý cho vựa sỉ rau củ: báo giá theo bảng từng khách (tải file Excel lên,
nhân bản cho khách khác, xuất Excel đúng mẫu gửi khách), nhập hàng, bán sỉ
(gồm hoá đơn tổng cho món lẻ chỉ biết tổng tiền: không tính tồn kho,
vẫn tính lãi lỗ và công nợ),
giao hàng hôm nay, công nợ khách theo số ngày được nợ riêng từng khách
(sắp đến hạn trước 3 ngày, đến hạn hôm nay, quá hạn — cần nhắc thanh toán), tồn & hao hụt, lãi lỗ theo ngày,
danh mục & giá (xuất Excel, tải Excel lên nhập/cập nhật hàng loạt, file mẫu),
kèm trang hướng dẫn sử dụng. Phí bao bì do vựa chịu, ghi trên từng đơn bán và tự cộng vào chi phí bao bì
ở Lãi lỗ theo ngày, không trừ vào tiền khách trả:
tổng phải thu = tiền hàng + vận chuyển thu khách.
Ví dụ bán 900.000đ, nhập 630.000đ, bao bì 20.000đ thì khách trả 900.000đ,
lãi thực 250.000đ.
Dùng tốt trên điện thoại (menu 3 gạch) và máy tính (thanh mục bên trái).
Dữ liệu tự lưu, không có nút đồng bộ thủ công.

## Hai chế độ chạy

### 1. Chế độ dùng thử (mặc định)

`config.js` để `GAS_URL: ""` thì web chạy với **dữ liệu mẫu** có sẵn.
Khách thêm/sửa/xoá được ngay, dữ liệu chỉ lưu trong trình duyệt của máy đang mở
(localStorage), không gửi đi đâu. Xoá dữ liệu trình duyệt là mất phần đã nhập thử.
Chế độ này đủ để gửi khách dùng thử ngay sau khi deploy Vercel.

### 2. Chế độ dữ liệu thật (Google Sheet làm nơi lưu)

Mọi thao tác trên web đọc/ghi vào Google Sheet
**"Ô Tính - Quản lý vựa sỉ rau củ"** thông qua Google Apps Script Web App.
Khách chỉ thao tác trên web, không cần mở Sheet. Sheet giữ riêng tư,
không chia sẻ công khai.

## Nối dữ liệu thật (làm một lần)

1. Mở Google Sheet "Ô Tính - Quản lý vựa sỉ rau củ".
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Xoá code mẫu, mở file `apps-script/Code.gs` trong repo này, sao chép toàn bộ dán vào, bấm **Lưu**.
4. Vào **Cài đặt dự án (biểu tượng bánh răng) → Thuộc tính tập lệnh → Thêm thuộc tính**:
   - Thuộc tính: `APP_TOKEN`
   - Giá trị: một chuỗi bí mật tự đặt (ví dụ chuỗi dài ngẫu nhiên), không dùng mật khẩu cá nhân.
5. Bấm **Triển khai → Triển khai mới**, chọn loại **Ứng dụng web**:
   - Thực thi với tư cách: **Tôi**
   - Ai có quyền truy cập: **Bất kỳ ai**
   - Bấm Triển khai, cấp quyền khi Google hỏi, sao chép **URL ứng dụng web** (kết thúc bằng `/exec`).
6. Mở `config.js`, điền:
   ```js
   window.APP_CONFIG = {
     GAS_URL: "https://script.google.com/macros/s/XXXX/exec",
     APP_TOKEN: "chuỗi-bí-mật-đã-đặt-ở-bước-4"
   };
   ```
7. Đẩy code lên GitHub, Vercel tự deploy lại. Mở web kiểm tra: thêm một đơn bán thử,
   mở Sheet xem dòng mới có xuất hiện ở tab **Bán sỉ** không, rồi xoá dòng thử trên web
   (hàng trong Sheet bị xoá hẳn, các dòng sau dồn lên).

Mỗi lần sửa `Code.gs` sau này, phải **Triển khai → Quản lý bản triển khai → sửa → Phiên bản mới**
thì URL cũ mới chạy code mới. Bản Code.gs hiện tại tự tạo tab **Bảng báo giá**,
**Chi tiết báo giá**, cột **Số ngày được nợ** ở cuối tab Công nợ khách và cột
**Số ngày được nợ (đơn này)** ở cuối tab Bán sỉ (hạn nợ riêng từng đơn bán,
để trống là theo hạn chung của khách) khi
web tải dữ liệu lần đầu sau khi triển khai phiên bản mới; không cần tạo tay.
Trước khi dán Code.gs mới, tính năng bảng báo giá/hạn nợ riêng chưa lưu được
trên dữ liệu thật (web báo rõ), các mục cũ vẫn dùng bình thường.
Bản 12/12 chốt cách tính phí bao bì: bao bì vựa chịu ghi trên đơn bán, không trừ
vào tiền khách trả, tự cộng vào Lãi lỗ theo ngày. Giao diện web tính đúng ngay,
nhưng cần dán lại Code.gs + triển khai phiên bản mới thì cột Tổng phải thu/
Doanh thu/Lãi ngày trong Sheet mới khớp. Đơn cũ đã ghi phí bao bì sẽ tính lại
theo cách mới khi xem/sửa lại.

## Deploy Vercel

Repo này là web tĩnh thuần (HTML/CSS/JS), không cần build:

1. Vào [vercel.com](https://vercel.com), **Add New → Project**, chọn repo GitHub `vua-si-rau-cu`.
2. Framework Preset: **Other**. Build Command và Output Directory để trống.
3. Bấm **Deploy**, chờ xong là có link dạng `https://vua-si-rau-cu.vercel.app` gửi khách dùng thử.

Mỗi lần đẩy code mới lên nhánh chính, Vercel tự deploy lại.

## Cấu trúc thư mục

```
index.html          Trang chính
config.js           Cấu hình kết nối dữ liệu (GAS_URL, APP_TOKEN)
assets/app.css      Giao diện
assets/app.js       Logic web + dữ liệu mẫu cho chế độ dùng thử
apps-script/Code.gs Cầu nối đọc/ghi Google Sheet (dán vào Apps Script)
vercel.json         Cấu hình Vercel
```

## Lưu ý bảo mật (đọc kỹ)

- Repo GitHub này **công khai**: tuyệt đối không đưa mật khẩu, khóa thật, thông tin
  khách hàng thật vào code. `APP_TOKEN` trong `config.js` ai vào web cũng xem được,
  nên nó chỉ là lớp chặn người lạ tình cờ, **không phải bảo mật thật**.
  Đủ cho bản dùng thử với dữ liệu mẫu; khi bán thật cho khách, cần đăng nhập tài khoản
  và máy chủ riêng giữ bí mật phía sau.
- Không chia sẻ Google Sheet công khai, không bật "bất kỳ ai có liên kết" cho Sheet.
  Chỉ Apps Script (chạy bằng tài khoản chủ shop) mới chạm vào Sheet.
- Link Vercel gửi cho khách dùng thử thì ai có link cũng mở được. Đừng ghi dữ liệu
  thật nhạy cảm lên bản dùng thử công khai.
- Nếu lộ token: đổi `APP_TOKEN` trong Thuộc tính tập lệnh và trong `config.js` cùng lúc.

## Giới hạn của bản dùng thử

- Chưa có đăng nhập, phân quyền nhân viên, nhật ký ai sửa/xoá.
- Cảnh báo công nợ chỉ hiện trên web khi mở vào xem, chưa tự gửi tin nhắn cho khách.
- Chưa có hoá đơn điện tử, đọc đơn tự động từ tin nhắn.
- Xoá dữ liệu là xoá hẳn, không khôi phục được (riêng hao hụt: xoá sẽ đưa kg hỏng/héo về 0).
