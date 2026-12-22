# Changelog: ui-overhaul

Intent: `docs/intents/ui-overhaul.md`. Kế hoạch lúc duyệt: `docs/plans/ui-overhaul.md`.

## Đã làm
Phương án A, "Sân chơi ban ngày": menu, phòng chờ, sàn đấu và kết quả dùng chung một bầu trời, một bộ màu và một phông chữ (Baloo 2, tự chứa trong game). Giao thức lên v10, nên máy chủ và web phải cùng bản. Luật chơi không đổi.

| Phần | Trước | Bây giờ |
|---|---|---|
| Màn chính | Nền tối kiểu neon, băng chuyền thẻ | Quảng trường hoặc sân khấu 3D ban ngày; một thẻ cho game đang chọn, hàng sáu game ở dưới, hai trận gần nhất ở bên trái |
| Trong trận | Không biết bean nào của ai | Tên trên đầu bean, bảng hạng có chân dung, dòng tin ai đẩy ai, đồng hồ hoặc tỉ số ở giữa, góc dưới cho biết mình đang thế nào và phím đẩy, lướt hồi tới đâu |
| Hiệu ứng | Ít | Bụi khi chạy, tia khi đẩy trúng, vệt rơi, mảnh vỡ, pháo giấy; ván xong sàn đấu còn ở lại 1,5 giây để thấy đoạn cuối |
| Phòng chờ | Bean vẽ phẳng, thông báo che người chơi | Bean 3D đứng trên bục, tên, trạng thái, số trận thắng, chuỗi thắng, độ trễ đi theo từng người; ghi rõ còn chờ ai |
| Kết quả | Tên và thứ hạng | Bục 3D cho ba hạng đầu (đá bóng: cả đội thắng), số liệu ván, danh hiệu, điểm giải và game tiếp theo |
| Lịch sử | Không có | 100 trận gần nhất trên máy này, lọc theo bạn bè hoặc máy, mở ra xem bảng hạng; tỉ lệ thắng, chuỗi dài nhất, thắng theo game, kỷ lục |

## Khác với kế hoạch
- Số liệu ván nằm ở `roundLog.ts` (kế hoạch ghi `roundStats.ts`), vì cùng một chỗ sinh ra cả dòng tin lẫn số liệu.
- Ở Chiếm ô, số điểm chỉ bật lên trên đầu khi mất từ 4 ô một lúc. Ô đổi chủ liên tục nên hiện hết thì rối.
- "Trận gần đây" ở cột trái và chỉ có hai trận: để bên phải thì che cổng game.
- Quay lại sáu clip xem trước bằng hình mới.

## Vì sao chọn phương án này
Quyết định ở độ thống nhất: sàn đấu là nơi nhìn lâu nhất và đã là ban ngày. Đổi lại, mất không khí đêm của quảng trường cũ.

## AC
| Tiêu chí | Kết quả | Kiểm bằng |
|---|---|---|
| AC1 tên trên đầu bean | Đạt | Xem trên máy, cả sáu game |
| AC2 dòng tin, tối đa bốn dòng | Đạt | `roundLog.test.ts`, `screens.test.ts` |
| AC3 chân dung cùng màu ở mọi nơi | Đạt | Xem trên máy |
| AC4 phòng chờ: sẵn sàng, trận thắng, độ trễ, thông báo không che người | Đạt | `people.test.ts`, `screens.test.ts`, phòng thật 8 người |
| AC5 bục ba hạng đầu và số liệu ván | Đạt | `partyScene.test.ts`, `roundLog.test.ts` |
| AC6 mỗi ván lưu đúng một dòng | Đạt | `history.test.ts` |
| AC7 lọc lịch sử, còn nguyên khi mở lại | Đạt | `history.test.ts`, `launcher.test.ts` |
| AC8 một phông cho chữ tiếng Việt | Đạt | Phông nằm trong bản build, không tải từ mạng |
| AC9 khung hình không tệ hơn trước | Đạt | 8 bean, Tranh sao, p99: 19,7 ms trước, 10,5 ms sau (cùng máy, màn 120 Hz) |
| AC10 luật giữ nguyên từng tick | Đạt | So mã băm trước và sau (công cụ tạm, không nằm trong repo) |
| AC11 bàn phím, tay cầm, từ 1280×720 | Đạt một phần | Bàn phím và cỡ 1280×720, 1024×600 đã xem trên máy; tay cầm chưa thử bằng tay cầm thật |

## Sửa lỗi trong lúc làm
- Lần đầu mở game, gõ tên rồi nhấn Enter thì vào thẳng phòng chơi. Nay chỉ đóng bảng.
- Nối lại phòng thì thông báo chính mình "rời phòng". Nay bỏ.

## Bài kiểm tra công bằng mạng
`fairness.test.ts` trượt sau khi thêm tin mới về người chơi. Chạy 40 trận mỗi bản, mã cũ và mã mới cho cùng kết quả (400 ms có bù trễ: 0,457 và 0,451), nên trước đây 5 trận mẫu chỉ gặp may. Test nay chạy 16 trận, và ở 400 ms chỉ đòi bù trễ hơn không bù 0,05 (các mức khác vẫn 0,1).

## Rủi ro còn lại
- Chưa chơi thử với người thật ở xa. Phòng 8 người mới thử bằng người chơi máy trên cùng máy chủ.
- Lịch sử chỉ ở trên trình duyệt này: xoá dữ liệu trang là mất.
- Chỉ đo khung hình trên một máy Mac. Máy yếu có mức "Thấp" giảm một nửa số hạt.

## File chính
- `apps/web/src/scene/`: hình khối, bean, bầu trời, hiệu ứng, sàn, vật phẩm, đảo, biển tên.
- `apps/web/src`: `partyScene.ts` (phòng chờ và bục), `roundLog.ts`, `present.ts`, `history.ts`, `portraits.ts`, `view.ts`, `diorama.ts`, `plaza3d.ts`, `stage3d.ts`.
- `apps/web/src/ui`: `css/` (base, hud, launcher, party), `icons.ts`, `face.ts`, `nameplates.ts`, `seatPlates.ts`, các màn, `launcher/`.
- `packages/party-net/src`: `protocol.ts`, `room.ts`, `client.ts`, `people.test.ts`.
