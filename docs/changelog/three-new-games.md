# Changelog: three-new-games

Intent: `docs/intents/three-new-games.md`. Kế hoạch lúc duyệt: `docs/plans/three-new-games.md`.

## Đã làm
Phương án A: mỗi game một file luật, bóng được dự đoán ở máy người chơi. Giao thức từ v6 lên v9, nên máy chủ và web phải cùng bản.

| Game | Luật thật sự đang chạy | Đo bằng bot |
|---|---|---|
| Bom nóng | Quả đầu sau 2 giây, ngòi 10 giây, mỗi quả sau ngắn đi 1 giây, thấp nhất 6. Đẩy trúng thì truyền bom, khoá 0,6 giây. Nổ hất văng trong 3 m. Cú đẩy chỉ mạnh 55% so với game khác. | Ván dài 12 giây (2 người) đến 36 giây (8 người); khoảng 63% bị loại vì bom |
| Chiếm ô | 60 giây, giẫm ô nào ô đó thành màu mình, rơi mất nửa số ô. Sự kiện: gió, "Cọ lớn". | Người thắng có 28 ô (2 người), 18,5 (4), 12 (8) |
| Đá bóng đội | 90 giây, 3 bàn thắng sớm, hoà thì thêm tối đa 30 giây bàn thắng vàng. Đội thiếu người chạy nhanh hơn cả trận. | Khoảng 4 bàn, 39 đến 64 giây một trận; hai bên thắng ngang nhau khi đủ người |

## Khác với kế hoạch
- Bom: ngòi ngắn hơn (10 xuống 6 giây thay vì 12 xuống 7), đẩy nhẹ hơn, không có động đất. Lý do: bản đầu đa số bị loại vì rơi chứ không phải vì bom.
- Đá bóng: thân bean mang màu đội, màu riêng thành đai trên đầu (kế hoạch ngược lại), vì đai nhỏ khó nhìn khi chen nhau.
- Đá bóng: bàn thắng tính cho người cuối cùng của đội ghi bàn chạm bóng, kể cả khi bóng đập đối thủ trước khi vào.
- Đá bóng: người rơi trở lại ngay khi rơi hết, không chờ thêm 1,5 giây.
- Cả ba game nằm trong một lần sửa, chưa tách thành ba PR.
- Sửa thêm lỗi có sẵn: ở sảnh 3D, cổng nào cũng mở game chơi gần nhất và phím ← → không đổi game.

## Vì sao chọn phương án này
Quyết định ở `correctness_risk`: nếu bóng chỉ nội suy thì trên màn hình đá trúng mà máy chủ tính trượt. Đổi lại phải tách luật ba game cũ và viết phần dự đoán.

## AC
| Tiêu chí | Kết quả | Kiểm bằng |
|---|---|---|
| AC1 truyền bom trong cùng tick | Đạt | `bomb.test.ts` |
| AC2 nổ đúng người, đúng tầm | Đạt | `bomb.test.ts` |
| AC3 bom mới sau 1,5 giây, ván luôn kết thúc | Đạt | `bomb.test.ts`, 200 hạt giống mỗi cỡ phòng |
| AC4 ô đổi chủ, điểm bằng số ô | Đạt | `paint.test.ts`, `games.test.ts` |
| AC5 rơi mất nửa số ô | Đạt | `paint.test.ts` |
| AC6 bàn thắng và giao bóng lại | Đạt | `soccer.test.ts` |
| AC7 cú sút phản hồi ngay ở ping 100 ms, lệch dưới 0,3 m sau 1 giây | Đạt | `party-net/games.test.ts` |
| AC8 cả sáu game tái lập được, có bot, chạy qua mạng mô phỏng | Đạt | `games.test.ts`, `determinism.test.ts`, test từng game |
| AC9 ba game cũ giữ nguyên từng tick | Đạt | So mã băm 235 nghìn tick trước và sau (công cụ tạm, không nằm trong repo) |
| AC10 giải 5 vòng không lặp game | Đạt | `cup.test.ts` |

## Rủi ro còn lại
- Chưa có người thật chơi thử: vui hay không, con số có vừa tay không thì chưa biết.
- Đá bóng 3 người (1 chọi 2): bên một người chỉ thắng khoảng 10 đến 17% với bot, dù đã được chạy nhanh hơn.
- Khi hai người tranh bóng ở ping cao, bóng có thể được chỉnh lại nhẹ trên màn hình.

## File chính
- `packages/party-sim/src`: `rules/`, `bots/`, `ops.ts`, `ball.ts`, `round.ts` (chỉ còn khung), `constants.ts`, `types.ts`, `arena.ts`.
- `packages/party-net/src`: `protocol.ts`, `room.ts`, `client.ts`.
- `apps/web/src`: `bombView.ts`, `soccerView.ts`, `diorama.ts`, `view.ts`, `games.ts`, `game.ts`, `online.ts`, `sfx.ts`, `plaza3d.ts`, `stage3d.ts`, `ui/nav.ts`, `ui/launcher/`, ba clip trong `public/previews/`.
