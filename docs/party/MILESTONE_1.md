# Party game: thiết kế Mốc 1 (2026-12-19)

> Tài liệu thiết kế ban đầu kèm nhật ký cập nhật theo thời gian. Cấu trúc và cách chạy hiện tại xem `README.md`.

Trạng thái: **bản đề xuất chờ duyệt**. Mọi con số trong tài liệu là giá trị khởi đầu để thử, chỉnh sau khi chơi thật.

## 1. Mục tiêu và câu hỏi kiểm tra

Một game chạy trên trình duyệt: 2–8 người vào chung một phòng bằng mã phòng, đẩy nhau trên một sàn đang sụp dần. Người đứng cuối cùng thắng ván.

**Mốc 1 chỉ trả lời một câu: đẩy nhau trên sàn sụp với bạn bè có vui không?**

Mốc 1 xong khi: ít nhất 4 người thật (hoặc 2 người thật cộng bot) chơi liền 10 ván mà không bị lỗi mạng nào làm hỏng ván, và có người tự muốn chơi tiếp.

### Ngoài phạm vi Mốc 1 (không làm)
- Nhiều mini-game, điểm cộng dồn nhiều ván, tùy biến nhân vật, bảng xếp hạng, tài khoản, lưu tiến trình.
- Mạng ngoài LAN (đặt máy chủ công khai, NAT, TLS). Mốc 1 chạy máy chủ trên một máy trong mạng nội bộ.
- Âm thanh phong phú, hiệu ứng điện ảnh, chất lượng đồ họa cao.
- Di động và cảm ứng. Mốc 1 chỉ bàn phím (WASD, Space).

## 2. Luật chơi: "Sàn sụp"

- Đấu trường: lưới ô vuông, mỗi ô 2×2 m, khoảng 9×9 ô (cắt góc cho gần hình tròn, khoảng 60 ô), nổi trên khoảng trống.
- Người chơi xuất hiện đều quanh rìa, quay vào trong.
- **Sụp ô:** ô nào có người (tâm thân nằm trong ô) đứng lên liên tục 0,8 s thì bắt đầu rung, và rơi đúng 0,7 s sau khi bắt đầu rung. Chạy ngang qua thì ô không sập, nhưng đứng lâu thì sập, nên phải luôn di chuyển. Ô rơi không quay lại. (Bản đầu cho ô rơi ngay sau lần chạm đầu: đo với bot cho thấy ván chỉ kéo dài 2–5 giây vì 60 ô cạn rất nhanh, nên đã đổi sang luật đứng lâu.)
- **Sụp ép buộc:** từ giây 40, mỗi 1,5 s thêm một ô ngẫu nhiên (ưu tiên ô ở rìa) rung và rơi, để ván không kéo dài vô tận.
- **Đẩy (Space):** đẩy mạnh những người trong vòng 1,3 m phía trước mặt. Hồi 1,0 s. Đòn đẩy không gây sát thương, chỉ tạo xung lực.
- **Loại:** rơi xuống dưới độ cao -4 m là bị loại, không hồi sinh trong ván.
- **Thắng:** người cuối cùng còn trụ. Nếu hết 120 s mà còn nhiều người thì tất cả người còn lại cùng hạng nhất. Hai người rơi cùng một tick thì cùng hạng.
- Sau ván: bảng kết quả 5 s rồi tự sang ván mới trong cùng phòng. Người mới vào giữa ván làm khán giả cho tới ván sau.

## 3. Điều khiển và chuyển động

Phần quyết định cảm giác, nên tách thành hàm thuần `stepBody` dùng chung cho máy khách và máy chủ.

| Thông số | Giá trị khởi đầu |
|---|---|
| Bán kính thân | 0,45 m |
| Tốc độ tối đa | 5,5 m/s |
| Tăng tốc | 28 m/s² |
| Ma sát khi thả phím | 22 m/s² |
| Xung lực đòn đẩy | 9 m/s cộng vào vận tốc người bị đẩy |
| Va chạm thân thân | đàn hồi mềm, đẩy hai thân ra khỏi nhau, không cộng sát thương |
| Trọng lực khi rơi | 22 m/s² |

- Xoay thân về hướng chạy, tốc độ xoay giới hạn để thấy được quán tính.
- Trên ô đang rung, người vẫn đi được cho tới khi ô rơi.
- Không có nhảy ở Mốc 1.

## 4. Camera và đồ họa

- Camera cố định, nhìn chéo từ trên xuống (pitch khoảng 55°, fov khoảng 38°), khung hình lấy trọn đấu trường. Không xoay chuột, không khóa chuột, không va chạm camera. Mục đích: loại bỏ cả một nhóm lỗi camera, rung và chặn lạ đã gặp ở bản MMO.
- Phong cách hoạt hình nhiều màu, mặt phẳng tô màu sáng, bóng đổ mềm đơn giản. Không film grain, không tia sáng, không SSAO, không độ phân giải thích ứng. Độ phân giải cố định theo cửa sổ.
- Nhân vật: thân "đậu" (viên nang tròn) có mắt, dựng từ khối hình cơ bản trong Blender, một mesh dùng chung, nhuộm 8 màu khác nhau. **Không có bộ xương**: chuyển động bằng co giãn và nghiêng trong code (chạy thì nghiêng và nhún, bị đẩy thì méo, rơi thì xoay). Không tốn credit dịch vụ ngoài.
- Ô sàn: khối hộp bo góc, ba màu xen kẽ, đổi màu và rung khi sắp sụp.

## 5. Kiến trúc

| Thư mục | Vai trò |
|---|---|
| `packages/party-sim` | Luật game thuần TypeScript: `stepBody`, va chạm, đòn đẩy, sụp ô, thắng thua, bộ sinh ngẫu nhiên có hạt giống. Không DOM, không socket, không `Date`, không `Math.random`. Dùng chung cho cả máy khách và máy chủ. |
| `packages/party-net` | Giao thức, `PartyRoom`, `PartyClient`, bộ mô phỏng mạng. Cổng duy nhất để nhận tin từ máy khách là `parseClientMessage`. |
| `packages/render-babylon` | Khởi tạo engine Babylon. |
| `apps/web` | Máy khách: Babylon dựng cảnh, nhập phím, dự đoán, nội suy, HUD, sảnh chờ. |
| `apps/server` | Máy chủ: bọc WebSocket quanh `PartyRoom`, đồng hồ tick, giới hạn chống lạm dụng. |

## 6. Mạng thời gian thực

Máy chủ có thẩm quyền. Máy khách không bao giờ quyết định vị trí hay ai bị loại.

- **Tick mô phỏng cố định 30 Hz** (33,3 ms) trên máy chủ. Mô phỏng chỉ phụ thuộc số tick, không phụ thuộc đồng hồ máy.
- **Input:** máy khách gửi `{seq, tick đoán, moveX, moveZ, shove}` mỗi khung hình, giới hạn 30 tin/giây. Máy chủ giữ input mới nhất của từng người cho mỗi tick. Thiếu input thì dùng lại input trước tối đa 5 tick, quá thì coi như thả phím.
- **Snapshot:** máy chủ gửi 15 Hz (cứ 2 tick một lần), gồm số tick, vị trí, vận tốc, hướng của từng thân, trạng thái ô thay đổi, người còn sống, và `ackSeq` cuối cùng của từng người nhận.
- **Dự đoán phía máy khách cho thân của chính mình:** chạy `stepBody` ngay khi bấm phím. Khi snapshot về, đặt lại theo máy chủ rồi chạy lại các input chưa được xác nhận (`seq > ackSeq`). Sai lệch nhỏ (dưới 0,15 m) được làm mượt trong 100 ms để không giật, sai lệch lớn thì nhảy thẳng.
- **Người khác:** hiển thị chậm hơn thời gian thật khoảng 100 ms và nội suy giữa hai snapshot. Không dự đoán người khác ở Mốc 1.
- **Đòn đẩy:** máy chủ quyết định. Máy khách chiếu hiệu ứng ngay (nhún, âm thanh) nhưng chuyển động của người bị đẩy chỉ đến từ snapshot.
- **Kết nối:** vào phòng bằng mã 4 ký tự. Giữ cơ chế `resume` đã có để rớt mạng ngắn quay lại được cùng thân. Mất kết nối quá 5 s coi như rời phòng.
- **Chống gian lận mức tối thiểu:** mọi tin nhắn qua `parseClientMessage`, giới hạn độ lớn và tần suất, giá trị di chuyển được kẹp về độ dài 1. LAN nên chưa cần hơn.

### Tin nhắn dự kiến
Máy khách gửi: `hello{v,name,resume?}`, `ready{on}`, `input{seq,mx,mz,shove}`, `ping{t}`.
Máy chủ gửi: `welcome{playerId,tickHz,...}`, `lobby{players,ready}`, `roundStart{seed,arena,spawns,startTick}`, `snap{tick,ackSeq,bodies,tiles}`, `elim{id,tick}`, `roundEnd{order}`, `pong{t}`.

## 6b. Độ bền và công bằng của mạng (yêu cầu cứng của Mốc 1)

WebSocket chạy trên TCP: mất gói không "mất" dữ liệu mà làm **đứng hình rồi dồn một loạt tin cùng lúc**. Thiết kế phải chịu được kiểu hỏng đó, không chỉ đường mạng đẹp.

### Nguyên tắc
1. **Máy chủ là đồng hồ.** Mọi thứ tính theo số tick của máy chủ, không theo giờ máy khách.
2. **Snapshot đầy đủ, không có delta.** Mỗi snapshot (khoảng 300 byte với 8 thân và 60 ô) mô tả toàn bộ trạng thái, nên mất hay trễ một cái không làm hỏng cái sau, và không cần cơ chế "xin gửi lại".
3. **Input gắn số tick và số thứ tự, gửi kèm vài input gần nhất.** Máy chủ giữ bộ đệm 2–3 tick để jitter nhỏ không đổi kết quả. Input đến muộn quá thì bỏ, input thiếu thì dùng lại cái trước (tối đa 5 tick, sau đó coi như thả phím).
4. **Công bằng ping khi đẩy:** máy chủ kiểm tra đòn đẩy theo vị trí các thân ở thời điểm người đẩy đang thấy (tua lại tối đa 200 ms bằng bộ nhớ lịch sử vị trí), chỉ tua phần xét trúng, không tua vật lý. Người ping cao vẫn đẩy trúng cái mình thấy, nhưng không quá 200 ms ưu đãi.
5. **Độ trễ hiển thị tự thích nghi:** máy khách vẽ chậm hơn máy chủ 2 chu kỳ snapshot cộng biên jitter đo được; khi mạng đứng hình, thân người khác ngoại suy tối đa 200 ms rồi đứng yên, không phóng đi lung tung.
6. **Mọi tin từ máy khách đi qua `parseClientMessage`**: kiểm kiểu, độ lớn, tần suất, kẹp giá trị.

### Tình huống phải xử lý và cách kiểm
| Tình huống | Hành vi đúng | Kiểm bằng |
|---|---|---|
| Trễ cao (200 ms) hoặc jitter lớn | Ván vẫn công bằng, thân của mình vẫn phản hồi ngay (dự đoán) | Mô phỏng mạng trong test |
| Mất gói / đứng hình 1–2 s rồi dồn tin | Không giật ngược quá 0,3 m, không phá luật | Mô phỏng mạng |
| Tin đến sai thứ tự hoặc lặp | Bỏ tin cũ, không áp dụng hai lần | Mô phỏng mạng |
| Rớt kết nối ngắn (dưới 5 s) | Quay lại đúng thân bằng mã `resume`, nhận snapshot đầy đủ | Test phòng |
| Rớt kết nối lâu | Thân bị coi như rời phòng, ván tiếp tục, người kia thấy rõ | Test phòng |
| Tab bị ẩn / máy ngủ | Gửi tín hiệu "vắng mặt"; quá 5 s thì như rời phòng | Test + thử tay |
| Vào phòng giữa ván | Làm khán giả, vào chơi từ ván sau | Test phòng |
| Chủ phòng/máy chủ sập | Máy khách báo "mất kết nối" và tự thử lại, không treo | Thử tay |
| Hai người cùng đẩy, cùng rơi một tick | Kết quả như luật (cùng hạng), giống nhau ở mọi máy | Test mô phỏng |
| Đồng hồ máy lệch | Không ảnh hưởng, vì dùng tick của máy chủ | Test |
| Máy khách gửi tin dị dạng hoặc dồn dập | Bị chặn hoặc ngắt, máy chủ không đổ | Test `parseClientMessage` |

### Công cụ kiểm thử cần làm trước khi làm tính năng
Một **bộ mô phỏng mạng** nằm giữa máy khách và máy chủ trong test, điều chỉnh được: độ trễ, jitter, tỷ lệ mất (mất gói TCP biểu hiện thành đứng hình rồi dồn), đảo thứ tự, lặp, ngắt kết nối. Mọi tình huống trên chạy tự động, lặp lại được với hạt giống, trong CI.

**Bất biến phải đúng trong mọi kịch bản:**
- Sau khi mạng ổn lại, trạng thái hiển thị của máy khách hội tụ về máy chủ (lệch không quá 0,15 m sau 1 s).
- Cùng input đến máy chủ thì cùng kết quả ván, bất kể thời điểm đến trong cửa sổ cho phép.
- Không có ván nào kẹt vĩnh viễn, không có thân "ma", không có người bị loại khác nhau giữa các máy.
- Tỷ lệ thắng theo vị trí xuất phát nằm trong sai số (đã có phép đo bằng bot: 400 ván mỗi cỡ, chưa thấy lệch).

### Cân bằng
- Phép đo vị trí xuất phát bằng bot làm thành test hồi quy (cho phép sai số theo số ván).
- Khi đổi thông số (đẩy, ma sát, thời gian ô), chạy lại bot đo độ dài ván và tỷ lệ thắng theo vị trí.
- Cân bằng giữa người ping khác nhau đo bằng bộ mô phỏng mạng: hai bot cùng trình độ, một bên ping 20 ms và một bên 200 ms, tỷ lệ thắng không được lệch quá mức đã chọn (đề xuất: không dưới 40% cho bên ping cao).

## 7. Bot

Bot chạy phía máy chủ, dùng cùng `party-sim`, để thử một mình với 8 thân:
- Bot cơ bản (`packages/party-sim/src/bot.ts`, đã làm): chọn một ô còn nguyên ở khu sàn còn nhiều ô, chạy tới đó theo đường chỉ qua ô còn đứng được kịp, giữ mục tiêu tới khi tới nơi; đẩy người trong tầm, ưu tiên đẩy về phía rìa.
- Bot quyết định mỗi 5–12 tick (170–400 ms) nên phản ứng trễ như người; mọi lựa chọn ngẫu nhiên dùng hạt giống nên ván có bot vẫn tái lập được.
- Đo trên 30 ván mỗi cỡ: với 8 bot ván kéo dài trung vị khoảng 46 s, 4 bot khoảng 56 s, 2 bot khoảng 70 s, một bot một mình khoảng 107 s.
- Dùng cho thử tải: 8 bot cộng 1 người trong 30 phút không lệch mô phỏng, không rò bộ nhớ.

## 8. Kiểm thử

Tự động (vitest, chạy trong CI):
- `party-sim` **tái lập được**: cùng hạt giống và cùng chuỗi input cho cùng kết quả sau 3.600 tick, trên máy khách và máy chủ.
- `stepBody`: tốc độ không vượt tối đa, ma sát dừng đúng, va chạm không xuyên nhau ở tốc độ cao nhất, đòn đẩy đúng hướng và đúng xung lực.
- Sụp ô: ô rơi đúng 0,7 s sau khi bắt đầu rung, chỉ rung sau khi có người đứng đủ 0,8 s, không rơi nếu không ai đứng; chạy ngang qua không làm sập.
- Thắng thua: một người sống sót, hòa cùng tick, hết giờ.
- Dự đoán và đối soát: với độ trễ giả lập 60 ms ± 30 ms và mất gói 2%, thân của mình không sai lệch quá 0,3 m so với máy chủ sau khi đối soát.
- `parseClientMessage`: từ chối tin sai kiểu, quá lớn, quá nhanh.

Thủ công (cần bạn):
- Ít nhất 3 buổi chơi với 3–4 người thật, ghi lại những lúc "thấy sai" (bị đẩy mà không hiểu vì sao, ô sụp không đúng lúc, giật).

## 9. Tiêu chí chấp nhận Mốc 1

1. Mở trang, nhập tên, tạo phòng và nhận mã; người khác nhập mã vào được.
2. Mọi người bấm sẵn sàng, sau đếm ngược 3 s ván bắt đầu.
3. Chạy, đẩy, ô sụp, bị loại, thắng thua hoạt động đúng luật mục 2, trong ván 2–8 thân (người và bot).
4. Dưới độ trễ 100 ms, thân của mình phản hồi phím trong dưới 1 khung hình (dự đoán), và không giật rõ.
5. 10 ván liên tiếp không lỗi, kết thúc đúng, không treo phòng.
6. Máy trung bình đạt 60 fps ổn định với 8 thân (độ phân giải cố định, không điều chỉnh tự động).
7. Toàn bộ test tự động ở mục 8 qua, typecheck sạch.

## 10. Thứ tự làm việc

1. Khung `party-sim`: kiểu dữ liệu, `stepBody`, ô sàn, hạt giống. Test tái lập.
2. Đồ họa tối thiểu cục bộ: đấu trường, thân đậu, camera cố định, chạy một mình trên máy (không mạng). **Điểm dừng 1: bạn chơi thử cảm giác chạy.**
3. Đòn đẩy, va chạm, ô sụp, luật thắng thua, bot cơ bản, chơi cục bộ với bot. **Điểm dừng 2: bạn chơi thử đẩy nhau với bot.**
4. `party-net` và `PartyRoom`: sảnh, tick, input, snapshot. Máy khách nối mạng với nội suy.
5. Dự đoán và đối soát, thử với độ trễ giả lập.
6. Thử với người thật, ghi các điểm lỗi, chỉnh thông số. **Điểm dừng 3: câu hỏi chính của Mốc 1.**

Mỗi bước là một thay đổi nhỏ, kèm test. Các điểm dừng là chỗ chỉ bạn chơi mới trả lời được, và có thể làm đổi thông số hoặc luật.

## 11. Rủi ro

- **Cảm giác điều khiển:** nếu chạy và đẩy không vui, kéo dài chỉnh thông số. Vì vậy điểm dừng 1 và 2 nằm trước khi làm mạng.
- **Mạng ngoài LAN:** chưa giải quyết. Chơi từ xa cần máy chủ công khai và đặt ở nơi mọi người truy cập được. Là việc của một mốc sau.
- **Tab bị ẩn:** trình duyệt hạn chế tần suất chạy khi tab bị ẩn. Cần xử lý: tab ẩn quá 5 s thì máy chủ coi như mất kết nối.
- **Dung lượng code cũ:** hai bản code cùng nằm trong một repo cho tới khi dọn, dễ nhầm. Quy ước: mọi thứ mới nằm dưới tiền tố `party-`.

## 12. Cần bạn xác nhận

1. Chế độ chơi: chỉ ván tự do cho phòng 2–8 người, hay có chế độ "đấu 1 mình với bot" làm sảnh khởi đầu?
2. Tên game (tạm gọi là "Sàn sụp" cho đến khi có tên khác).
3. Đòn đẩy dùng Space (có thể đổi sang chuột trái).

## Cập nhật: party-net và bộ mô phỏng mạng (đã làm)

- Lõi phòng (`PartyRoom`), lõi client (`PartyClient`) và bộ mô phỏng mạng nằm ở `packages/party-net` (thuần, chạy được trong test), không nằm ở server như dự định ban đầu. Server chỉ bọc socket.
- Kích thước snapshot thực tế khoảng 1,5 KB (danh sách người chơi gửi kèm mỗi lần), không phải ~300 B; tối ưu để sau.
- `scenarios.test.ts`: 19 tình huống (độ trễ 100/200/400 ms, giật, đứng hình 1,5 s, link kiểu datagram, nối lại, rớt, người vào muộn, tab ẩn, spam, sai phiên bản, lặp lại kết quả...).
- Bộ mô phỏng tìm ra 2 lỗi thật: (1) server treo vô hạn khi nhận một loạt input có đòn đẩy; (2) client phát lại input gửi từ sảnh khi vòng mới bắt đầu nên thân dự đoán văng 5–15 m. Cả hai đã sửa và có test.
- Chưa làm: kiểm thử công bằng ping (lag compensation so với không), test cân bằng theo ô xuất phát, nối vào party-web, bọc socket ở server.


## Cập nhật: nối PartyClient vào party-web (đã làm)

- `apps/web` chạy qua giao diện chung `Playable` (`playable.ts`): `LocalGame` (một mình / bot trong máy) và `OnlineGame` (qua `PartyClient`). View và giao diện chỉ đọc `Playable` (nay còn `hub()`, `hud()`, `results()`, xem mục giao diện mới ở cuối).
- `?sim=<ping ms>&bots=N`: cả phòng + bot + đường truyền giả lập chạy trong trang, để cảm nhận ping 100/200/400 ms không cần server. Enter = sẵn sàng.
- `?online=wss://...`: nối WebSocket thật (`SocketLink`, tự nối lại, tăng dần thời gian chờ). Chưa thử với server thật vì chưa có server bọc `PartyRoom`.
- Quyết định: cửa sổ bù trễ giữ 6 tick (200 ms); người ping ~400 ms chấp nhận thiệt hơn (đo được 59% so với 98%).


## Cập nhật: server socket và sảnh (đã làm)

- Server (`apps/server`, `npm run server`): mỗi mã phòng là một `PartyRoom` riêng tại `/party/<MÃ>`, phòng bị xoá khi trống, tối đa 32 phòng và 128 socket. Kiểm tra Origin, hello timeout, heartbeat, khung nhị phân bị đóng.
- Web: màn hình sảnh (tên, tạo phòng, vào phòng bằng mã, chơi một mình). Địa chỉ không tham số hiện sảnh; `?room=MÃ` là link mời; `?online=`, `?sim=`, `?bots=` vẫn bỏ qua sảnh. Mã phòng 5 ký tự, bỏ 0/O/1/I/L (`party-net/roomCode.ts`).
- Chưa làm: chơi qua internet (cần wss), danh sách phòng công khai, chọn số bot trong phòng.


## Cập nhật: multigame (đã làm)

- Ba game dùng chung sàn, thân đậu, đòn đẩy và mạng: **Sàn sụp** (`collapse`), **Tranh sao** (`stars`: 60 giây, nhặt sao, rơi mất nửa số sao và về lại chỗ xuất phát), **Thanh quét** (`sweep`: hai thanh quay nhanh dần hất người ra, sàn sụp từ mép sau 20 giây, người cuối cùng thắng). Khác với phương án "đua chạy" đã hỏi: đua cần đường chạy dài không vừa camera cố định hiện tại nên làm kiểu sinh tồn trên cùng sàn.
- `party-sim`: `Round.game`, `Round.stars`, `Body.score`; `stepRound` rẽ nhánh theo game; bot biết chơi cả ba. Số đo bot (30 ván): Thanh quét trung vị 50–61 giây, Tranh sao luôn 60 giây (người đứng đầu 6–16 sao).
- Giao thức v2: tin `pick` (chỉ chủ phòng, chỉ ở sảnh, đổi game thì mọi người phải sẵn sàng lại), snapshot có `game`, `rt` (tick của vòng), `stars`, điểm trong từng thân. Chủ phòng là người vào sớm nhất còn trong phòng.
- Thanh quét không dự đoán phía client: va chạm do server quyết định, thân của mình bị kéo về khi bị hất. Thanh được vẽ ở thời điểm server sẽ nhận input của mình (nửa RTT) để người ping cao ít bị thiệt.
- Web: sảnh chọn game (nút 1/2/3 hoặc bấm), `?game=` cho chế độ bot trong máy, người tạo phòng chọn trong menu.


## Cập nhật: giao diện mới (đã làm)

- Máy trạng thái màn hình: menu đầu → sảnh (`hub`) → đếm ngược / đang chơi → kết quả → sảnh. `Playable.screen` cho biết đang ở màn nào; `UiRoot` (`ui/root.ts`) chỉ hiện đúng màn đó, đưa `takeNotices()` ("X vào phòng", "Chủ phòng chọn «…»", mất/nối lại kết nối) vào thông báo ngắn.
- Mỗi màn đọc một trạng thái thuần dữ liệu do `Playable` dựng: `HubState`, `HudState`, `ResultsState` (`playable.ts`). `LocalGame` và `OnlineGame` cùng sinh ra chúng nên sảnh/kết quả dùng chung cho chơi với máy và chơi mạng. Chơi với máy từ menu có sảnh riêng (`LocalGame(..., lobby=true)`); `?bots=N` vẫn vào thẳng vòng chơi.
- **Thêm game mới** chỉ cần một mục trong `GAMES` (`games.ts`): tên, icon, nhãn, mô tả, gợi ý phím, và các hàm `top`, `board`, `value`, `banner`. Thẻ chọn game ở sảnh, thanh trên, bảng điểm và cột giá trị ở kết quả tự lấy từ đó. Khi nạp trang có kiểm tra mọi `GAME_IDS` đều có mục đăng ký.
- Mã nằm ở `apps/web/src/ui/`: `dom.ts` (hàm `h()` dựng DOM), `styles.css` (màu, bo góc, nút dùng chung), `menuScreen`, `hubScreen`, `hudScreen`, `resultsScreen`, `pauseMenu`, `toasts`, `root`. Mỗi màn chỉ dựng lại DOM khi trạng thái đổi (so JSON); phần đổi mỗi khung hình (thanh đẩy, đếm ngược, fps) ghi thẳng.
- Phím: Enter/R = sẵn sàng (sảnh) hoặc chơi lại (kết quả, chơi với máy), 1–3 chọn game (chỉ chủ phòng), Esc = menu tạm dừng (không dừng trận online). Phím tắt bị bỏ qua khi đang gõ chữ hoặc focus nút.
- Chọn game chuyển từ menu đầu vào sảnh; chỉ chủ phòng bấm được thẻ game.
- Rời phòng/về màn hình đầu: tải lại trang (cách đơn giản nhất để bỏ socket và phòng).
- Kiểm: `games.test.ts` (registry, sảnh chơi với máy), `online.test.ts` cập nhật cho API mới. Đã xem bằng mắt sảnh và HUD trên `?sim=100&bots=3`; chưa xem bằng mắt màn kết quả, menu đầu và menu Esc. `ui/screens.test.ts` (jsdom, 18 test) kiểm từng màn với trạng thái giả: sảnh (tag người chơi, chỉ chủ phòng chọn game, nút sẵn sàng, chép link), HUD (đếm ngược, bảng điểm, banner), kết quả, menu Esc, thông báo, `UiRoot` chuyển màn, menu đầu (tên, tạo phòng, vào bằng mã, chơi với máy).
- Chưa làm: kiểm bằng mắt các màn còn lại, giao diện cho màn hình nhỏ/cảm ứng (mới có một điểm ngắt CSS), danh sách phòng công khai, chọn số bot trong phòng, âm thanh.


## Cập nhật: launcher kiểu thư viện game (đã làm)

Giao diện 3 cột trước đó bị loại vì không giống thứ cần (launcher có thư viện, sảnh chờ...). Thay bằng:
- **Launcher** (`ui/launcher/`): thanh bên (Trang chủ, Thư viện, Bạn bè, Cài đặt, hồ sơ), trang chủ (gợi ý chơi tiếp, phòng đang mở, vào bằng mã, người gặp gần đây), thư viện (ảnh bìa game), trang từng game (Tạo phòng, Phòng công khai, Chơi với máy, danh sách phòng của game đó, vào bằng mã). Link mời `?room=` hiện thanh "Vào ngay" ở đầu.
- **Sảnh chờ** (`hubScreen.ts`): ảnh bìa game, hàng đổi trò (chủ phòng), 8 chỗ ngồi có bean đúng màu (chỗ trống "Đang chờ…", người xem ở hàng riêng), mã phòng + chép link, nút sẵn sàng.
- **Hồ sơ và cài đặt** lưu trên máy (`store.ts`, localStorage): tên, màu bean, độ nét (thấp/vừa/cao = tỉ lệ điểm ảnh 1/1,5/2, do người chơi chọn, game không tự hạ), hiện fps/ping. "Bạn bè" là những người đã chơi chung (chưa có tài khoản).
- **Giao thức v3**: `hello` mang `color` (màu xin, 0..7) và `pub` (người vào đầu tiên quyết định phòng có công khai không); roster có `color` (màu xin nếu còn trống, không thì màu trống đầu tiên, giữ khi nối lại). Phòng có `publicInfo(code)`.
- **Server**: `GET /rooms` trả danh sách phòng công khai (tối đa 50: mã, game, số người, đang chơi hay chờ, chủ phòng). Nếu cấu hình `ALLOWED_ORIGINS` thì chỉ trả cho các origin đó.
- Chưa làm: mũ/phụ kiện (cần model 3D), âm thanh (game chưa có tiếng), mời bạn trực tiếp (chưa có tài khoản), màu bean riêng trong `?sim=`. Màn kết quả, menu Esc và trang Hồ sơ/Cài đặt chưa xem bằng mắt (có test jsdom).

### Sửa: mỗi game một thẻ

Bố cục thanh bên + thư viện bị thay: launcher giờ là thanh trên (logo, ô vào bằng mã, Bạn bè, Cài đặt, hồ sơ) và một hàng thẻ, mỗi game một thẻ (`deckPage` trong `ui/launcher/pages.ts`). Trên thẻ có sẵn: ảnh bìa, mô tả, số phòng đang mở và tối đa 3 phòng để vào ngay, nút Tạo phòng, Công khai, Chơi với máy. Game chơi gần nhất đứng đầu. Bạn bè, Cài đặt, Hồ sơ mở thành bảng phủ lên trên.

### Sửa: băng chuyền thẻ

Hàng thẻ thành băng chuyền lặp vô hạn (`deckPage`): thẻ ở giữa to và có đủ nút, hai bên mỗi phía hai thẻ nhỏ dần và mờ dần (danh sách ngắn thì lặp lại để vòng không đứt). Lướt bằng phím ← →, con lăn, nút ‹ ›, chấm bên dưới, hoặc bấm vào thẻ bên cạnh. Phím bị bỏ qua khi đang gõ mã hoặc đang mở bảng Cài đặt/Bạn bè/Hồ sơ.

### Sửa: thẻ lớn có clip gameplay

Thẻ ở giữa lớn hơn (460 px): clip gameplay thật phát lặp ở đầu thẻ (chỉ thẻ đang focus phát, các thẻ khác dừng ở khung đầu), rồi tên, mô tả, thể loại, ba ô thông tin (số người, thời lượng một ván, chế độ Online / Với máy), số phòng đang mở và nút. Dữ liệu nằm trong `GameDef` (`duration`, `online`, `offline`); thời lượng lấy từ số đo bot.

Clip là các file `apps/web/public/previews/<game>.webm` (640x360, khoảng 0,65 MB mỗi file), quay từ chính game: mở `?record=<collapse|stars|sweep>` trên dev server, trang chơi một vòng với bot rồi quay 9 giây canvas và gửi lên `/__preview/<game>` (plugin `previewSaver` trong `vite.config.ts`, chỉ có ở dev, chỉ nhận ba tên game, tối đa 8 MB). Đổi luật hoặc đồ hoạ thì quay lại clip. Thiếu clip thì thẻ vẫn hiện ảnh bìa.

### Sửa: ba thẻ ngang nhau

Ba thẻ ở giữa băng chuyền (thẻ focus và hai thẻ bên) cùng kích thước 380 px, đều có clip và đủ nút bấm; thẻ focus chỉ có viền sáng. Chỉ hai thẻ ngoài cùng nhỏ hơn và mờ, bấm vào thì được đưa vào.

### Sửa: giao diện kiểu gaming

(Đã thay, xem "New look and match history" ở cuối. `styles.css`, `theme.css`, `bigpicture.css` không còn.)

`ui/theme.css` (nạp sau `styles.css`) đổi toàn bộ phong cách: nền không gian tối có lưới chuyển động, neon xanh lơ và hồng, nút và nhãn vát góc, tiêu đề chữ đậm nghiêng viết hoa, thẻ game viền sáng khi focus, HUD/đếm ngược/kết quả cùng bảng màu. Bố cục nằm ở `styles.css`, màu và kiểu chữ ở `theme.css`, nên đổi theme chỉ cần sửa file sau. Dùng font hệ thống (Arial Black/Impact), không tải font ngoài.

### Sửa: hoàn thiện giao diện hub

- Sảnh chờ: banner phát clip gameplay của game đang chọn, chỗ ngồi lớn lấp đầy chiều cao, bean nhấp nhô và nhảy lên khi sẵn sàng, thanh tiến độ sẵn sàng.
- Kết quả: bục nhận giải cho ba hạng đầu (nhất cao nhất), từ hạng 4 trở đi là bảng.
- Chuyển màn có hiệu ứng trượt vào; tắt hết khi hệ thống đặt `prefers-reduced-motion`.

### Sửa: chuyển động của băng chuyền

Thẻ chuyển bằng chuyển động 3D có lò xo (thẻ ngoài xoay nghiêng, lùi sâu, tối đi và nối đuôi nhau), thẻ vừa tới có vệt sáng quét qua và tên game trượt vào, thẻ nghiêng theo con trỏ, nút ‹ › có hiệu ứng bấm, khi mở launcher các thẻ toả ra từ giữa. Nền phát sáng theo màu của game đang focus (`accent` trong `GameDef`). Các hiệu ứng tắt khi hệ thống đặt `prefers-reduced-motion`.

## Cập nhật: giao diện kiểu Big Picture

Toàn bộ giao diện đổi sang kiểu Steam Big Picture: ít thứ trên màn hình, một mục tiêu chính.

- Nền toàn màn hình là clip gameplay của game đang chọn, làm mờ và đổi màu theo game (`ui/backdrop.ts`).
- Launcher: hàng 3 ô lớn, game đang chọn hiện tiêu đề lớn, mô tả, số người, thời lượng, phòng đang mở, và nút chính "Tạo phòng". Hồ sơ, bạn bè, cài đặt, nhập mã phòng là các bảng mở từ thanh trên.
- Sảnh chờ: mã phòng, game chủ phòng chọn, nút "Sẵn sàng" lớn, 8 chỗ ngồi.
- Điều hướng bằng bàn phím và tay cầm: mũi tên/d-pad di chuyển focus theo hướng gần nhất, Enter/A xác nhận, Esc/B quay lại (`ui/nav.ts`). Thanh gợi ý phím ở cuối màn hình (`ui/hints.ts`). Không điều hướng khi đang chơi.
- Test: `pickNext` (chọn ô theo hướng) và các màn launcher viết lại cho DOM mới.

## Cập nhật: ba kiểu màn hình chính, màn chào, âm thanh

Cài đặt → Giao diện (hoặc `?look=neon|poster|stage` để thử):

- **Sân khấu 3D** (`stage3d.ts`): cảnh 3D thật của game đang chọn (sàn xoay, bean chạy nhảy, sao, thanh quét, ô sụp), camera nghiêng theo chuột. Đổi kiểu này cần tải lại trang.
- Âm thanh giao diện tổng hợp bằng Web Audio, không dùng file (`sfx.ts`, tắt trong Cài đặt).
- **Quảng trường** (`plaza3d.ts`, `?look=plaza`): đảo nổi 3D với một cổng sáng cho mỗi game. Mũi tên trên menu làm bean đi tới cổng của game đang chọn; WASD tự đi, lại gần cổng thì chọn game đó, bước vào cổng là bấm "Tạo phòng".

- Sau thử nghiệm, hai kiểu Neon và Poster đã bỏ; còn Quảng trường (mặc định, cổng có mô hình thu nhỏ sống của sàn game) và Sân khấu 3D.

## Cập nhật: vật phẩm (power-up), giao thức v4

- Mỗi vòng có vật phẩm rơi lên ô sàn (đầu tiên sau 5 giây, rồi 6 giây một lần, tối đa 3). Đi qua để nhặt, giữ một vật phẩm một lúc: **Tăng tốc** (chạy nhanh hơn 45%, 5 giây), **Khiên** (không bị đẩy và không bị thanh quét hất, 6 giây), **Đẩy mạnh** (đẩy mạnh 1,7 lần, xa hơn, hồi nhanh gấp đôi, 8 giây).
- Mô phỏng: `Round.items`, `Body.power/powerLeft`, sự kiện `pickup`/`powerEnd` (`round.ts`, `items.test.ts`). Bot nhặt vật phẩm gần.
- Mạng: protocol v4 (thân thể thêm `power`, `powerLeft`; ảnh chụp thêm `items`). Cần server dùng cùng bản world.
- Giao diện: khối vật phẩm lơ lửng, hào quang quanh bean đang giữ (nhấp nháy khi sắp hết), thanh thời gian giữa màn hình.

## Cập nhật: mượt hơn, bù ping vừa phải

- Máy chủ gửi ảnh chụp 30 lần mỗi giây (trước là 15), nên bean của người khác mượt hơn. Độ trễ nội suy tối thiểu giảm từ 3 xuống 2 tick, tối đa từ 12 xuống 8.
- Bộ đệm đầu vào của máy chủ giảm (2 → 1 tick), nên phím bấm có tác dụng sớm hơn.
- Bù ping cho cú đẩy giảm từ 200 ms xuống 100 ms. Người ping cao vẫn được giúp một chút, nhưng người bị đẩy không bị trúng những cú mà trên màn hình của họ đã né xong. Tỉ lệ đẩy trúng so với người ping 20 ms: ping 100 ms 0,96; 200 ms 0,77; 400 ms 0,52.
- Biên dịch sẵn vật liệu của vật phẩm để khung hình đầu tiên khi nhặt không bị khựng.

## Mid-round events and dash (protocol v5)

- **Events** (`party-sim`, `Round.event`): the first starts at 12 s, each lasts 8 s, then 12 s of calm. Kind and wind direction come from the round's seeded random, so the schedule is the same on the server, in a copy and in a replay. Wind (all games): carries bodies on the floor along at 2.6 m/s without changing their velocity. Gold (stars): every star counts double. Quake (collapse, sweep): one more tile falls every 1.2 s.
- **Dash** (Shift): velocity jumps to 14 m/s the way the keys point (else the way it faces), 2.5 s cooldown. It is also a ram: the normal body collision does the pushing.
- Wire: `WireInput.dash`, 14th body field `dashCooldown`, snapshot `rev = [kind, ticksLeft, windDir]`. Client prediction runs the same dash and wind (`moveBody(b, input, wind)`).
- View: dash stretch and streak, wind streaks, camera tremble in a quake, bigger glowing stars in gold. HUD: event chip with wind arrow and time bar, dash bar under the shove bar.
- Not done yet: sound for dash/events, bots that dash, hold-to-shove and block.

## Gameplay logic pass

- Fixed: a power-up (or star) lying on a tile that fell stayed in the round for ever, unreachable, and held one of the three power-up slots, so collapse and sweep rounds stopped getting new power-ups. Items and stars now go with their tile.
- Final duel: with three or more players at the start and two left, the floor starts going at once (one more tile every 1.5 s), so the players already out wait less (8-player collapse: 38 s to 32 s on average over 40 seeded rounds with bots).
- Bots dash on long clear runs (stars, collapse) and lean into the wind, so they are not carried off the rim while standing still.
- View: the leader of the star game wears a crown.

## Map layouts

- Three shapes for collapse and stars, picked from the round's seed (`pickLayout`): classic island, donut (a 3×3 hole in the middle, shoving someone in is a kill) and cross (the four corners are missing, narrow arms). The sweeper keeps the classic island because its bars turn on the middle.
- A layout is only a set of tiles that start `gone`; the tile list, the wire format and the protocol are unchanged, so clients need nothing new. Spawns use the ring spot, or the middle of the nearest tile when there is a hole there. The view does not animate tiles that start gone.
- Measured with bots (30 seeded rounds each): collapse lasts about 39 s on classic and donut, about 28 s on the cross (less floor); stars is 60 s whatever the shape. No layout leaves a round that does not end.

## Floors: ice and pads (protocol v6)

Each round has a floor picked from the seed (`pickFloor`): plain, ice (middle patch, slow to start and stop), pads (four spokes, spring a moving body up to `PAD_SPEED` the way it goes) or both. The sweeper never gets pads. The tile `kind` is fixed per round and travels in the snapshot as `state + 3 * kind`; the snapshot also carries `map: [layout, floor]` for the name on the HUD. The harness picks plain-floor seeds unless `floors: true`, so netcode scenarios are not decided by the floor.

## Cup (online only)

The host of a lobby can set a cup of 3 or 5 rounds (`{t:'cup', rounds}`; only before its first round). The games then take turns by rule (collapse, stars, sweep, and round again), each round is worth `players - place + 1` points (places that tie share them) and the host cannot pick a game or change the cup until it is over. The room keeps `cupTotal`, `cupDone` and the points; the snapshot carries `cup: [done, total]` and each roster entry `pts`. The results screen of a round shows the standings, crowned after the last one, and the cup starts over after it. A local game (against bots) has no cup yet.

## Sounds

`Sfx` has game sounds made on the spot (shove, dash, pickup, fall, event start); `View.onGameEvent` hands each round event to `main`, with whether it is about the local player.

## Three more games (protocol v9)

Bom nóng (`bomb`), Đá bóng đội (`soccer`) and Chiếm ô (`paint`). What was built and measured: `docs/changelog/three-new-games.md`.

- **Rules per game**: `stepRound` runs what all games share and calls the hooks of `RULES[game]` (`party-sim/src/rules/`, contract in `rules/types.ts`). A new game is one rule file, one bot file (`bots/`), an entry in `GAME_IDS` and one in `GAMES` (web).
- **Order** in a cup and on screen: collapse, stars, bomb, soccer, sweep, paint. Two games of the same kind never follow each other and a cup of 5 never repeats one.
- **Wire**: body flags bit 2 holds the bomb, bits 3 and 4 the team; tile code `state + 3 * kind + 9 * (owner + 1)`; snapshot fields `bomb` (ticks left), `ball` (`[x, z, vx, vz, last toucher]`) and `goals`.
- **Ball prediction**: the client replays its unused inputs on the ball too (`ball.ts` is shared with the server), so an own kick answers at once. The ball is drawn in the present when the own bean touched it last or is near, and in the past with the other beans otherwise.
- **Home screen**: in the 3D looks the row of tiles is hidden, so it could not take the focus and every portal started the last game played. Portals and the left/right keys now choose the game themselves.

## New look and match history (protocol v10)

One daylight look for the menus, the room, the arenas and the results. What was built and measured: `docs/changelog/ui-overhaul.md`.

- **CSS**: `ui/css/base.css` has the colours, the type and the shared parts; `hud.css`, `launcher.css` and `party.css` (room and podium) have one screen each. Sizes are in `em` of one font size that follows the window, so a screen scales as a whole. The font (Baloo 2) comes from npm and is part of the build.
- **3D parts** in `scene/`: beans, sky, floor, pickups, particles (one pool with a ceiling), signs. The arena, the plaza, the stage, the room and the podium are built from them. Things that repeat are thin instances.
- **Room and podium**: `partyScene.ts` draws both; `UiRoot` projects names onto them after the frame is drawn.
- **What happened in a round**: `roundLog.ts` reads the events the client already gets, on the player's machine. A fall counts for whoever shoved last within 3 s. When part of a round was missed, the numbers are left out, not guessed.
- **Records in a room**: the server counts wins, rounds and streaks and sends them with everybody's ping in a `people` message, at most once a second and only when something changed. A client reports its own round trip in `ping`.
- **History**: `history.ts`, `localStorage` key `party.history.v1`: 100 rounds, and totals that outlive them. Rounds of `?bots`, `?sim` and `?record` are not kept.
- **Preview clips**: `?record=<game>` films one with the dev server running. Do it again after a change of look.
