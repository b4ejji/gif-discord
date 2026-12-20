# GIF Discord

Ứng dụng web xử lý GIF trên thiết bị. Chọn Emoji để xuất GIF vuông tối đa 128 × 128 px, dưới 256.000 byte. Chọn Sticker để xuất APNG đúng 320 × 320 px, dưới 512.000 byte. Ảnh được căn giữa, giữ tỉ lệ và có thể có nền trong suốt. Khi cần, ứng dụng giảm màu, số khung hình hoặc kích thước nội dung.

## Safari iPhone

Đưa các file `index.html`, `style.css`, `codec.js`, `apng.js`, `app.js`, `manifest.webmanifest` và `sw.js` vào cùng một thư mục trên GitHub Pages. Mở URL HTTPS của trang bằng Safari, chọn Chia sẻ → Thêm vào Màn hình chính để dùng như ứng dụng. Trang có thể dùng offline sau khi tải và lưu bộ nhớ đệm thành công.

Không có icon tùy chỉnh trong giao diện hoặc manifest. iOS có thể tự tạo hình đại diện cho mục trên Màn hình chính.

## Mở trên máy tính

Mở `Nen-GIF.html` bằng trình duyệt. Đây là bản độc lập. Sau khi sửa mã nguồn, chạy `node build.cjs` để tạo lại.

## Giới hạn

File đầu vào tối đa 50 MB và 16 megapixel. Giới hạn này giúp tránh dùng quá nhiều bộ nhớ trên điện thoại. GIF phức tạp có thể giảm độ mượt hoặc độ nét khi nén.
