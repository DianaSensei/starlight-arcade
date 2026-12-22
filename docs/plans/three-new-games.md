Intent: docs/intents/three-new-games.md

# Ba game mới: Bom nóng, Chiếm ô, Đá bóng đội

## ✅ Chosen: A. Bảng luật theo game, bóng có dự đoán

Duyệt ngày 2026-12-23. Mọi con số là giá trị khởi đầu, chỉnh sau khi đo bằng bot và chơi thử. Con số và chi tiết thật sự đã làm: `docs/changelog/three-new-games.md`.

<details><summary>Rejected: B. Thêm nhánh if vào round.ts, bóng chỉ nội suy</summary>

Bóng hiện trễ hơn thân mình khi ping cao nên đá trượt quả bóng đang thấy, và `round.ts` sẽ sát giới hạn 800 dòng. Bảng so sánh ở cuối tài liệu.

</details>

## Luật chơi

### 1. Bom nóng (`bomb`), sinh tồn
- Một người ôm bom. Ngòi đầu tiên 12 giây, mỗi quả sau ngắn đi 1 giây, thấp nhất 7 giây.
- Đẩy trúng ai thì bom sang người đó (trúng nhiều người thì người gần nhất). Người vừa nhận phải chờ 0,6 giây mới truyền tiếp được. Khiên chặn được bom.
- Người ôm bom chạy nhanh hơn 12% để đuổi kịp người khác.
- Bom nổ: người ôm bị loại, ô dưới chân và 4 ô cạnh rơi, ai đứng trong 3 m bị hất văng. Sau 1,5 giây có bom mới cho một người ngẫu nhiên.
- Rơi khỏi sàn cũng bị loại. Người cuối cùng thắng.

### 2. Chiếm ô (`paint`), tính điểm
- Đứng lên ô nào thì ô đó thành màu của mình, kể cả ô của người khác. Sàn không sụp.
- Hết 60 giây, ai nhiều ô nhất thắng. Bằng nhau thì cùng hạng.
- Rơi khỏi sàn thì mất một nửa số ô (thành ô trống) và về chỗ xuất phát.
- Sự kiện giữa vòng: gió, và "Cọ lớn" (tô cả 4 ô cạnh trong 8 giây).

### 3. Đá bóng đội (`soccer`), theo đội
- Chia hai đội theo hạt giống của vòng; số lẻ thì một đội hơn một người. Đội hiện bằng đai màu trên bean và vòng dưới chân.
- Sân chữ nhật trên lưới ô sẵn có, hai hốc gôn ở hai đầu. Thành sân chỉ chặn bóng; người vẫn bị đẩy rơi và trở lại sau 1,5 giây.
- Chạy vào bóng để dẫn, Space để sút theo hướng đang bấm.
- Trận 90 giây, đội nào đủ 3 bàn thì thắng sớm. Hoà thì thêm tối đa 30 giây bàn thắng vàng, vẫn hoà thì cùng hạng.

Thứ tự trong giải và trên màn hình: Sàn sụp, Tranh sao, Bom nóng, Đá bóng đội, Thanh quét, Chiếm ô, để hai game cùng kiểu không đứng cạnh nhau.

## Yêu cầu và tiêu chí chấp nhận
- AC1: When bom đang ở A và A đẩy trúng B không có khiên, the system shall chuyển bom sang B trong cùng tick.
- AC2: When ngòi về 0, the system shall loại đúng người đang ôm, làm rơi ô quanh đó và chỉ hất người trong 3 m.
- AC3: While còn từ hai người, when bom vừa nổ, the system shall giao bom mới sau 1,5 giây; ván luôn kết thúc.
- AC4: When một thân đứng trên ô trong Chiếm ô, the system shall gán ô cho người đó, và điểm luôn bằng số ô đang giữ.
- AC5: When một thân rơi trong Chiếm ô, the system shall bỏ một nửa số ô và đặt lại thân về chỗ xuất phát.
- AC6: When bóng qua vạch gôn, the system shall cộng bàn cho đội đối diện và giao bóng lại từ giữa sân.
- AC7: Ở ping 100 ms, bóng do mình đá shall phản hồi ngay trên máy mình và hội tụ về máy chủ (lệch dưới 0,3 m sau 1 giây).
- AC8: Cả sáu game shall tái lập được cùng hạt giống, có bot biết chơi, chạy trọn ván qua bộ mô phỏng mạng.
- AC9: Ba game cũ shall giữ nguyên từng tick so với trước khi sửa.
- AC10: Giải 5 vòng shall không lặp game.

## Trường hợp biên
- Người ôm bom rơi khỏi sàn: bom mất theo, giao quả mới sau 1,5 giây.
- Người ôm bom rời phòng: thân đứng yên tới hết vòng như mọi game khác, nên bom nổ ở đó.
- Hai người đẩy nhau cùng tick: chỉ cú đẩy của người ôm bom chuyển bom.
- Chơi một mình: Bom nóng kết thúc khi nổ; Đá bóng là sân tập một gôn.
- Người vào giữa ván: xem, không có thân, không có đội.
- Bóng kẹt ở góc quá 4 giây: đẩy nhẹ về giữa sân.

## Xử lý lỗi
| Tình huống | Phản hồi | Người chơi thấy |
|---|---|---|
| Máy khách phiên bản giao thức cũ | Máy chủ từ chối (`version`) | "Phiên bản không khớp" |
| Snapshot thiếu trường mới | Máy khách bỏ qua | Không đổi |

## Kiến trúc

```mermaid
flowchart LR
  subgraph sim[party-sim]
    round[round.ts: khung một tick] --> rules[rules/: mỗi game một file]
    round --> ball[ball.ts: vật lý bóng]
    bot[bot.ts] --> bots[bots/: cách chơi mỗi game mới]
  end
  subgraph net[party-net]
    room[PartyRoom] --> round
    client[PartyClient: dự đoán thân và bóng] --> ball
  end
  web[apps/web: hình, HUD, kết quả, launcher] --> client
```

## Các bước (mỗi game một PR)
1. Tách luật của ba game cũ ra bảng luật, so mã băm từng tick trước và sau. Bom nóng: luật, bot, giao thức v7, hình, HUD, launcher, clip.
2. Chiếm ô: chủ của ô trên đường truyền, giao thức v8, màu ô, bảng điểm, bot, clip.
3. Đá bóng: đội, vật lý bóng, dự đoán ở máy khách, giao thức v9, kết quả theo đội, bot, clip.

Launcher phải sửa để chứa 6 game: quảng trường đang xếp cổng cho 3 game, `vite.config.ts` chỉ nhận ba tên clip.

## Tradeoffs
Ưu tiên: `correctness_risk` (game cũ và mạng không được hỏng), `convention_fit` (CONVENTIONS.md), còn lại theo mặc định.

| Priority | A. Bảng luật theo game, bóng có dự đoán ★ | B. Thêm nhánh if vào round.ts, bóng chỉ nội suy |
|---|---|---|
| 1. `correctness_risk` | ⚠️ fair - Phải tách luật của 3 game cũ ra bảng; chặn lỗi bằng cách so mã băm từng tick trước và sau khi tách | ❌ poor - Bóng hiện trễ hơn thân mình một khoảng ping cộng bộ đệm, nên đá trúng trên màn hình mà máy chủ tính trượt |
| 2. `convention_fit` | ✅ good - Luật vẫn ở party-sim, mỗi game một file, giống cách GAMES đã làm cho giao diện | ⚠️ fair - round.ts đã 537 dòng, thêm 3 game sẽ sát giới hạn 800 dòng |
| 3. `reversibility` | ✅ good - Mỗi game một PR, gỡ được riêng; không có dữ liệu lưu trữ | ✅ good - Cũng chỉ là code, gỡ bằng revert |
| 4. `native_approach` | ✅ good - Dùng lại dự đoán và đối soát sẵn có cho quả bóng | ✅ good - Theo đúng cách rẽ nhánh hiện có |
| 5. `performance_and_scale` | ✅ good - Snapshot thêm vài số, dự đoán bóng là phép tính nhỏ mỗi tick | ✅ good - Không thêm phép tính ở máy khách |
| 6. `operational_load` | ✅ good - Không thêm dịch vụ hay cấu hình | ✅ good - Không thêm dịch vụ hay cấu hình |
| 7. `cost_to_build` | ⚠️ fair - Thêm bước tách luật và phần dự đoán bóng | ✅ good - Ít file đổi hơn, không phải tách luật cũ |

★ Recommended: A. Bảng luật theo game, bóng có dự đoán - decided on correctness_risk; costs: cost_to_build.
