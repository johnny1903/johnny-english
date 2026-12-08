# Johnny English

Web app luyện **Shadowing** và **nghe chép chính tả** tiếng Anh cho người Việt, dùng trên điện thoại và tablet.

## Chạy trên máy tính

Cần [Node.js](https://nodejs.org) 22 trở lên, không cần cài thêm thư viện. Bấm đúp `start.bat`, trình duyệt sẽ mở `http://localhost:5173`.

App chạy ngay trên máy bạn nhưng vẫn cần Internet để phát video YouTube, dịch và lấy phiên âm.

Xem thử giao diện trên điện thoại cùng Wi-Fi: `node server.mjs --lan` (micro không hoạt động qua địa chỉ `http://192.168…`, chỉ dùng được khi app đã đưa lên https).

## Cách dùng

- **Trang chủ:** video gợi ý dưới 5 phút theo 11 chủ đề, tự cập nhật mỗi ngày.
- **Thêm link:** dán link YouTube bất kỳ có phụ đề tiếng Anh.
- **Shadowing:** bấm vào câu để nghe, bấm *Shadow* để đọc theo và xem từ nào nói đúng (xanh) hoặc chưa đúng (đỏ).
- **Chép chính tả:** nghe, điền từ còn thiếu, Enter để sang ô tiếp theo.
- **Bookmark / Complete:** lưu bài đang dở hoặc đánh dấu đã học xong; xem lại ở mục *Của tôi*.

## Đưa lên GitHub (làm sau khi đã chạy thử)

1. Đẩy mã lên nhánh `main`, vào *Settings → Pages → Source: GitHub Actions*.
2. Triển khai `worker/` lên Cloudflare Workers rồi điền địa chỉ vào `web/config.js` (cần cho chức năng *Thêm link*).

## Giới hạn

- YouTube đôi khi tạm chặn việc lấy phụ đề (nhất là khi gọi nhiều hoặc từ máy chủ đám mây).
- Bản dịch là dịch máy (Google), phiên âm lấy từ Datamuse (giọng Mỹ).
- Điểm Shadowing dựa trên nhận diện giọng nói của trình duyệt, chỉ mang tính tham khảo.
- Quảng cáo bên trong video do YouTube chèn, app không chặn.
- Tiến độ học lưu trên từng thiết bị, không đồng bộ giữa các máy.

## Kiểm thử

```
node --test
```
