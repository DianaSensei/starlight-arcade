---
title: Ba game hiện có quá giống nhau nên chơi liền nhiều vòng bị lặp
status: done
type: feature
originator: DianaSensei
created: 2026-12-23
updated: 2026-12-23
plan: docs/plans/three-new-games.md
changelog: docs/changelog/three-new-games.md
superseded_by:
signal_band:
resolution:
---

# Ba game hiện có quá giống nhau nên chơi liền nhiều vòng bị lặp

## Problem
Nhóm bạn chơi giải 3 hoặc 5 vòng gặp lại cùng ba game, trong đó hai game cùng là "trụ lại trên sàn". Không có game nào chơi theo đội.

## Evidence
- `packages/party-sim/src/types.ts`: `GAME_IDS` chỉ có `collapse`, `stars`, `sweep`.
- `packages/party-net/src/room.ts`, `endResults`: giải 5 vòng quay lại game đầu từ vòng 4.

## Desired outcome
Phòng có thêm ba game với mục tiêu khác hẳn (truyền bom, chiếm ô, ghi bàn theo đội), chơi được cả qua mạng lẫn với máy.

## Success signal
Giải 5 vòng không lặp game nào. Mỗi game mới chơi trọn ván với bot và qua bộ mô phỏng mạng. Có vui hay không: needs confirmation, cần người thật chơi thử.

## Non-goals
- Chơi qua internet (wss), cảm ứng, tài khoản.
- Thay hình ảnh của ba game cũ.

## Affected systems
| System / area | Why it is affected | Source |
|---|---|---|
| `packages/party-sim` | Luật và bot của game mới | đã đọc |
| `packages/party-net` | Giao thức, phòng, dự đoán bóng | đã đọc |
| `apps/web` | Hình trong trận, HUD, kết quả, launcher | đã đọc |

## Constraints
none stated

## Originator's idea (non-binding)
Bom nóng, Chiếm ô, Đá bóng đội; làm lần lượt.

## Open questions
- none

## Decision log
- 2026-12-23 - back-filled from the request; accepted by asking to build it
- 2026-12-23 - plan approved: A (one rule file per game, predicted ball)
- 2026-12-23 - built and tested; whether the games are fun still needs real players
