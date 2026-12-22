---
title: Giao diện không cho biết ai là ai, trận xong không để lại gì
status: done
type: feature
originator: DianaSensei
created: 2026-12-23
updated: 2026-12-23
plan: docs/plans/ui-overhaul.md
changelog: docs/changelog/ui-overhaul.md
superseded_by:
signal_band:
resolution:
---

# Giao diện không cho biết ai là ai, trận xong không để lại gì

## Problem
Trong trận không biết bean nào là của ai và ai vừa đẩy ai. Phòng chờ và màn kết quả chỉ có tên và thứ hạng. Trận xong thì mất hết, không có lịch sử. Menu tối kiểu neon và sàn đấu sáng màu trông như hai game khác nhau.

## Evidence
Xem trên máy ngày 2026-12-23:
- Trong trận: trên đầu bean không có tên, bảng điểm hầu hết các game không có màu người chơi, hai thanh đẩy và lướt không có nhãn.
- Phòng chờ: thông báo che thẻ người chơi, bean vẽ phẳng, "Mã phòng —" khi chưa có mã.
- Chữ: Arial Black nghiêng thiếu dấu tiếng Việt, nên "HẠNG", "HỒ SƠ" lẫn hai kiểu chữ.
- `apps/web/src/store.ts`: chỉ lưu hồ sơ, cài đặt, bạn gặp gần đây và game cuối; không có trận nào.
- `apps/web/src/ui/`: ba file CSS (`styles`, `theme`, `bigpicture`) chồng lên nhau, sửa một chỗ phải dò cả ba.

## Desired outcome
Nhìn vào là biết ai đang ở đâu, ai dẫn, chuyện gì vừa xảy ra. Kết quả có điều để khoe, xem lại được các trận cũ. Menu, phòng chờ và sàn đấu là cùng một thế giới.

## Success signal
Sáu game và mọi màn hình theo một kiểu. Vẫn giữ tốc độ khung hình như hiện tại. Có đẹp và dễ đọc hơn không: needs confirmation, người dùng xem trên máy.

## Non-goals
- Tài khoản, đồng bộ lịch sử giữa các máy, bảng xếp hạng chung.
- Cảm ứng, điện thoại.
- Đổi luật chơi.
- Mẫu nhân vật mới hoặc trang phục.

## Constraints
- Chỉ 3D, không hình người chơi vẽ phẳng. Bề mặt mờ, không bóng.
- Chữ trên màn hình bằng tiếng Việt.

## Open questions
- none

## Decision log
- 2026-12-23 - back-filled from the request; accepted by asking to build it
- 2026-12-23 - plan approved: A (daytime playground), font Baloo 2 from npm
- 2026-12-23 - built as planned; differences in the changelog
