# GIF Discord

Ứng dụng web xử lý GIF và video trên thiết bị. Chọn Emoji để xuất GIF vuông tối đa 128 × 128 px, dưới 256.000 byte. Chọn Sticker để xuất GIF 320 × 320 px, dưới 512.000 byte hoặc tạo APNG cho Discord. GIF giữ số khung và thời gian từng khung. Video được lấy khung theo FPS đã chọn. Khi cần, ứng dụng giảm màu hoặc kích thước nội dung.

## Safari iPhone

Đưa các file `index.html`, `style.css`, `codec.js`, `apng.js`, `app.js`, `manifest.webmanifest` và `sw.js` vào cùng một thư mục trên GitHub Pages. Mở URL HTTPS của trang bằng Safari, chọn Chia sẻ → Thêm vào Màn hình chính để dùng như ứng dụng. Trang có thể dùng offline sau khi tải và lưu bộ nhớ đệm thành công.

Không có icon tùy chỉnh trong giao diện hoặc manifest. iOS có thể tự tạo hình đại diện cho mục trên Màn hình chính.

## Mở trên máy tính

Mở `Nen-GIF.html` bằng trình duyệt. Đây là bản độc lập. Sau khi sửa mã nguồn, chạy `node build.cjs` để tạo lại.

## Giới hạn

File đầu vào tối đa 50 MB. GIF tối đa 16 megapixel và 5.000 khung. Video cần định dạng trình duyệt đọc được và tối đa 5.000 khung ở FPS đã chọn. Nếu không thể đạt giới hạn dung lượng với đủ khung, ứng dụng báo lỗi.
