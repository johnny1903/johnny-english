# Johnny English

Web app luyện **Shadowing** và **nghe chép chính tả** tiếng Anh cho người Việt, dùng trên điện thoại và tablet.

## Chạy trên máy tính

Bấm đúp `start.bat`, trình duyệt sẽ mở `http://localhost:5173`.

**Mang sang máy khác:** chép **toàn bộ** thư mục này (gồm cả thư mục ẩn `.git` và thư mục `runtime`) sang máy Windows 10/11 64-bit rồi bấm đúp `start.bat`. Không cần cài gì. Lần đầu thêm video trên máy mới, Git sẽ mở cửa sổ đăng nhập GitHub.

Nếu thư mục `runtime` bị thiếu (ví dụ tải mã từ GitHub): cài Node.js và Git, rồi chạy `node scripts/pack.mjs`.

App chạy ngay trên máy bạn nhưng vẫn cần Internet để phát video YouTube, dịch và lấy phiên âm.

Xem thử giao diện trên điện thoại cùng Wi-Fi: `node server.mjs --lan` (micro không hoạt động qua địa chỉ `http://192.168…`, chỉ dùng được khi app đã đưa lên https).

## Cách dùng

- **Trang chủ:** video theo chủ đề. Danh sách chỉ thay đổi khi bạn tự thêm video.
- **Shadowing:** bấm vào câu để nghe, bấm *Shadow* để đọc theo và xem từ nào nói đúng (xanh) hoặc chưa đúng (đỏ).
- **Chép chính tả:** nghe, điền từ còn thiếu, Enter để sang ô tiếp theo.
- **Bookmark / Complete:** lưu bài đang dở hoặc đánh dấu đã học xong; xem lại ở mục *Của tôi*.

## Thêm video (chỉ trên máy tính)

Bấm đúp `start.bat`, rồi chọn một trong hai:

- **Một link:** nút *Thêm link*. Nếu video không có phụ đề, bạn chọn *Loại bỏ* hoặc *Vẫn thêm* (chỉ xem).
- **Hàng loạt:** *Cài đặt → Dán link hàng loạt*, bấm *Kiểm tra link*, tick video muốn thêm rồi bấm *Update*.

```
# Ẩm thực
https://www.youtube.com/watch?v=...
# Khoa học
https://youtu.be/...
```

Video mới xếp lên đầu chủ đề, video cũ giữ nguyên. App tự đẩy lên GitHub, điện thoại thấy sau vài phút.

## Bản trên điện thoại

GitHub Pages đăng thư mục `web/` mỗi khi nhánh `main` thay đổi (*Settings → Pages → Source: GitHub Actions*).

## Giới hạn

- YouTube đôi khi tạm chặn việc lấy phụ đề. Khi đó hãy thử lại sau.
- Bản dịch là dịch máy (Google), phiên âm lấy từ Datamuse (giọng Mỹ).
- Điểm Shadowing dựa trên nhận diện giọng nói của trình duyệt, chỉ mang tính tham khảo.
- Quảng cáo bên trong video do YouTube chèn, app không chặn.
- Tiến độ học lưu trên từng thiết bị, không đồng bộ giữa các máy.

## Kiểm thử

```
node --test
```
