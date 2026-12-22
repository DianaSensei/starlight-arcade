Intent: docs/intents/ui-overhaul.md

# Làm lại giao diện, hiệu ứng, kết quả và lịch sử

## ✅ Chosen: A. Sân chơi ban ngày

Duyệt ngày 2026-12-23. Trời sáng, khối bo tròn, phông Baloo 2. Quảng trường và sân khấu ở màn chính đổi từ đêm sang ngày.

<details><summary>Rejected: B. Đêm hội</summary>

Giữ menu đêm, đổi sàn đấu của sáu game sang ban đêm có đèn rọi, phông Be Vietnam Pro. Bean và hiệu ứng nổi hơn, nhưng phải chỉnh lại màu và ánh sáng của cả sáu game.

</details>

## Tradeoffs
Ưu tiên: dễ đọc khi đang chơi (từ yêu cầu), một thế giới thống nhất (từ yêu cầu), ít phải làm lại, giữ tốc độ khung hình.

| Tiêu chí | A. Sân chơi ban ngày | B. Đêm hội |
|---|---|---|
| Dễ đọc trong trận | Tốt, nếu làm dịu màu ô: hiện ô trắng và xanh quá sáng | Tốt hơn: bean và hiệu ứng nổi trên nền tối |
| Thống nhất | Tốt: menu theo màu sàn đấu đang có | Tốt: sàn đấu theo menu đang có |
| Phải làm lại | Ánh sáng của quảng trường và sân khấu (`plaza3d.ts` 643 dòng, `stage3d.ts` 271 dòng, đều đặt nền và sương đêm) | Ánh sáng và màu ô của sáu game (`view.ts`, `diorama.ts`, `soccerView.ts`, `bombView.ts`), quay lại sáu clip xem trước |
| Mất gì | Không khí đêm của quảng trường | Màu tươi sáng của sàn đấu; ô đổi màu trong Chiếm ô phải chỉnh lại để không lẫn với nền |
| Phông chữ | Baloo 2, 206 KB, giấy phép OFL | Be Vietnam Pro, 1,5 MB cả gói, chỉ nhúng 3 kiểu; OFL |

Đề xuất A: quyết định ở độ thống nhất. Sàn đấu là nơi người chơi nhìn lâu nhất và đã là ban ngày.

## Các chặng
Mỗi chặng chơi được ngay và được báo lại trước khi sang chặng sau.

1. **Nền chung.** Một bộ biến màu, bo góc, cỡ chữ, mỗi màn hình một file CSS, thay cho ba file ghi đè nhau; phông chữ mới tự chứa trong game; bộ biểu tượng; chân dung bean dựng từ mô hình 3D, dùng ở mọi nơi có tên người chơi. Màn chính (quảng trường, sân khấu) đổi sang ban ngày. Sửa chữ, thông báo che thẻ, "Mã phòng —", bot lọt vào danh sách bạn.
2. **Trong trận.** Tên trên đầu bean (mình, người dẫn đầu, đội). Đồng hồ hoặc tỉ số ở giữa. Bảng hạng có chân dung. Dòng tin "Bình đẩy Lan". Nút đẩy và lướt có phím và hồi chiêu. Hướng dẫn phím chỉ hiện vài giây đầu. Bầu trời, ánh sáng, màu ô mới; ngôi sao ra hình ngôi sao, mỗi vật phẩm một hình. Hiệu ứng khi đẩy trúng, rơi, nhặt, ô vỡ, chạy, ghi bàn.
3. **Phòng chờ và thông tin người chơi.** Bean 3D đứng trên bục, tên và trạng thái đi theo; số trận thắng, chuỗi thắng, độ trễ của từng người trong phòng; mã phòng lớn; chọn game có hình; thấy còn chờ ai.
4. **Kết quả.** Bục 3D cho ba hạng đầu và pháo giấy (đá bóng: cả đội thắng); bảng hạng có số liệu ván; danh hiệu; điểm giải và game tiếp theo.
5. **Lịch sử và hồ sơ.** Trang Lịch sử với bộ lọc, chi tiết từng trận; hồ sơ có số ván, tỉ lệ thắng, chuỗi thắng, thắng theo game; trận gần đây ở màn chính.

## Thiết kế
- **Số liệu ván** (`roundStats.ts`, hàm thuần, chạy trên máy người chơi): đọc các sự kiện đã có (`shove.hit`, `out`, `respawn`, `pickup`, `star`, `bombPass`, `goal`, `kick`). Lần rơi tính cho người đẩy trúng cuối cùng trong 3 giây. Không đổi luật, không gửi thêm gì.
- **Số liệu phòng**: máy chủ đếm ván thắng, số ván, chuỗi thắng và đo độ trễ. Gửi trong thông điệp riêng khi có thay đổi, không nằm trong mỗi ảnh chụp trạng thái. Giao thức lên v10.
- **Lịch sử**: `history.ts`, `localStorage` khoá riêng `party.history.v1`, tối đa 100 trận, trận cũ nhất bị bỏ. Chỉ lưu trên máy này.
- **Tên trên đầu bean**: phần tử DOM đặt theo toạ độ chiếu từ camera, chỉ đổi `transform`.
- **Hiệu ứng**: một bể hạt dùng lại, có trần số hạt; mức hình ảnh thấp thì giảm một nửa.

```mermaid
flowchart LR
  R[party-sim: sự kiện] --> P[Playable: máy hoặc mạng]
  S[party-net: số liệu phòng v10] --> P
  P --> V[Cảnh 3D và hiệu ứng]
  P --> H[HUD, dòng tin]
  P --> T[roundStats] --> K[Kết quả] --> L[history] --> F[Lịch sử, hồ sơ]
```

## Tiêu chí chấp nhận
- AC1: While đang trong ván, the system shall hiện tên trên đầu mọi bean còn sống, bean của mình khác kiểu, và tên không che bean ở gần camera hơn.
- AC2: When một người đẩy trúng người khác, có người rơi, truyền bom hoặc ghi bàn, the system shall thêm một dòng tin trong 0,2 giây; tối đa bốn dòng cùng lúc.
- AC3: The system shall hiển thị chân dung cùng màu với bean ở bảng hạng, dòng tin, phòng chờ, kết quả và lịch sử.
- AC4: While ở phòng chờ, the system shall cho thấy từng người đã sẵn sàng hay chưa, số trận thắng trong phòng và độ trễ; thông báo không che người chơi.
- AC5: When ván kết thúc, the system shall hiện ba hạng đầu trên bục 3D và số liệu ván của từng người; tổng số lần đẩy rơi không vượt quá tổng số lần rơi.
- AC6: When một ván kết thúc mà mình có chơi, the system shall lưu đúng một dòng lịch sử, kể cả khi tải lại trang ở màn kết quả.
- AC7: Lịch sử shall lọc được theo tất cả, với bạn bè, với máy, và còn nguyên sau khi đóng trình duyệt.
- AC8: Mọi chữ tiếng Việt shall dùng một phông, không lẫn ký tự của phông khác, kể cả khi không có mạng.
- AC9: Với 8 bean và mọi hiệu ứng, thời gian khung hình p99 shall không tệ hơn trước khi sửa trên cùng máy.
- AC10: Luật của sáu game shall giữ nguyên từng tick.
- AC11: Mọi màn hình shall dùng được bằng bàn phím và tay cầm như hiện tại, và vừa từ 1280×720 trở lên.

## Trường hợp biên
- Vào giữa ván: số liệu ván chỉ tính từ lúc vào, nên không trao danh hiệu và ghi "xem" thay vì lưu lịch sử.
- Mất kết nối rồi vào lại trong ván: vẫn lưu một dòng, số liệu ghi là chưa đủ.
- Một mình hoặc hai người: bục chỉ có số người thật có.
- Hoà: cùng hạng, đứng cùng bậc.
- Tên dài: cắt bằng dấu ba chấm, xem đủ ở phòng chờ.

## Xử lý lỗi
| Tình huống | Phản hồi | Người chơi thấy |
|---|---|---|
| Không ghi được `localStorage` | Bỏ qua, chơi tiếp | Trang Lịch sử báo "Máy này không cho lưu lịch sử" |
| Dữ liệu lịch sử hỏng | Bỏ dòng hỏng, giữ dòng còn lại | Không gì cả |
| Máy chủ còn chạy v9 | Từ chối như hiện nay | Thông báo khác phiên bản đang có |

## Rủi ro
- Khối lượng lớn, chạm mọi màn hình. Giảm bằng năm chặng, chụp trước và sau từng màn.
- Hiệu ứng làm chậm máy yếu. Đo trước và sau, có trần số hạt.
- Clip xem trước cũ lệch với hình mới. Quay lại bằng `?record=` sau chặng 2.
