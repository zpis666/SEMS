# P3-B module.order + module.recycle（10 个端点；规则 T02、T03、T04、T05、T16、T06、T07、T08；逾期任务）

先读 `P3-00-业务模块共同约定.md`。SDS 重点：3.5、3.6、5.2、5.3.3、5.5、7.2（理解 T02 的预扣/补偿已由状态机完成）、7.5.1。**这是全系统最关键的一组**，严格按基线 4.3 每一行。

## 1 规则（`OrderTransitionRules`、`RecycleTransitionRules`）

载荷：`BorrowPayload(orderType, clientRequestId) implements IdempotentPayload`；`StartUsePayload(...)`；`ReturnPayload(returnStationId)`；`LostPayload(reason)`；`RecyclePayload(remark)`；T03 用 `OrderRefPayload(orderNo)`。

| 规则 | 要点 |
| --- | --- |
| T02 IDLE→DELIVERING，USER | guard：袋所在站启用（4009）。在持上限 4004 由状态机事务内完成，**规则里不要再查**。action：插入订单（PENDING_USE，SDS 3.5 T02 行字段），`order_no` 冲突重试 ≤ 3 次（同事务内用 `SAVEPOINT` 不现实——改为：生成号前先 `SELECT EXISTS`，仍冲突则抛出由 Service 层整体重试 fire，最多 3 次）；`ref_type=ORDER, ref_no=orderNo`；push orderChanged + stockChanged（取袋站）+ dashboardChanged；stock 无（已预扣） |
| T03 DELIVERING→IDLE，USER | guard：订单为本袋在持订单、属本人（2002）、PENDING_USE（4005）；action：→CANCELLED、`cancelled_at`；stock 袋所在站 +1 |
| T04 自环，USER | guard：本人、PENDING_USE（4005）、按类型必填（3001，基线 4.4 + C-29）；SEND 运单号：先查重 4007，插入/更新时捕获 `DuplicateKeyException` → 4007（事务随之回滚）；`recipientPhone` 只存 `MaskUtils.maskPhone` 结果；action：→IN_USE、`started_at` |
| T05 自环，USER | guard：本人、IN_USE（4005）、归还站存在 3002 且启用 4009；action：→RETURNING、`return_station_id`、`return_declared_at`；push todoChanged(归还站) |
| T16 DELIVERING→LOST，PLATFORM_ADMIN | guard：在持订单（4005）、`now − borrowed_at ≥ C-04`（4010）、reason 必填（DTO）；action：→LOST、`lost_reason`、`lost_at` |
| T06 DELIVERING→RECYCLING，STATION_ADMIN（键 DELIVERING+RECYCLE） | guard：在持订单为 IN_USE/RETURNING（4005）；patch `(操作者站, +1)`；action：→FINISHED、`recycle_station_id`、`finished_at`；原为 RETURNING 且确认站≠申报站时 remark"跨站投放：{申报站名}→{确认站名}"；push：原为 RETURNING 时 todoChanged(归还站与确认站) |
| T07 DELIVERING→IDLE，STATION_ADMIN（键 DELIVERING+RECYCLE_UNUSED） | guard：在持订单为 PENDING_USE（4005）；patch `(操作者站, 0)`；action：→CANCELLED、`recycle_station_id`、`cancelled_at`；stock 确认站 +1 |
| T08 LOST→RECYCLING，STATION_ADMIN（键 LOST+RECYCLE） | patch `(操作者站, 0)`；action：找到该袋最近一条 LOST 订单（可能没有——T17 在途遗失的袋无订单，只写日志 remark"在途遗失找回"）；有订单时在 `lost_reason` 末尾追加"；已找回：{yyyy-MM-dd HH:mm:ss} {站点名}"，**只追加一次**（已含"已找回"则不再追加） |

在持订单定位：`bag_id = ? AND status IN ('PENDING_USE','IN_USE','RETURNING')`（SDS 3.5.1）。订单状态更新带前态条件，0 行 → 4005。

## 2 接口

| 端点 | 要点 |
| --- | --- |
| `POST /orders`（USER） | `@RateLimit` borrow（C-14）；SDS 5.2.2 取袋 1~5：先按 `clientRequestId` 回放（本人 → 返回该订单；他人 → 3001）；fire；捕获 4002 / `DuplicateKeyException`（`client_request_id` UK）时回查一次再决定回放或抛原错误。返回订单详情 VO。审计 `ORDER/BORROW` |
| `POST /orders/{orderNo}/cancel`、`/start`、`/return`（本人） | 先查订单（3002）、校验本人（2002），再 `fire(order.bagCode, ...)`；审计 `CANCEL/START_USE/DECLARE_RETURN`，target `#orderNo` |
| `GET /orders/mine`（USER） | 状态筛选、分页，附 `holdingCount` |
| `GET /orders/{orderNo}`（登录） | 本人/平台/相关站管（借、还、回收站之一为本站），否则 2002；时间线取 `bag_transfer_log WHERE ref_type='ORDER' AND ref_no=?` —— **注意**：T03~T08、T16 的日志也要 `ref_type=ORDER, ref_no=订单号`，否则时间线不全（T08 无订单时为 NONE） |
| `GET /orders`（平台/站管） | 筛选 `orderNo`、`bagCode`、`status`、`orderType`、`overdue`、`stationId`、`beginTime/endTime`（按 `borrowed_at`）；站管强制"借/还/回收站之一为本站"；手机号掩码 |
| `POST /orders/{orderNo}/lost`（平台） | T16；审计 `ORDER/CONFIRM_LOST` |
| `POST /recycles`（站管） | `{bagCodes[], remark}`；`BatchExecutor`；逐袋按 SDS 5.3.3 选事件后 fire；审计 `RECYCLE/CONFIRM` |
| `GET /recycles/pending`（站管） | 本站 RETURNING 订单：订单号、袋码、类型、申报时间、用户手机号掩码 |

`OverdueScanJob`（`module.order`）：SDS 7.5.1 一条 UPDATE，`@Scheduled(cron="${sems.job.overdue-cron}")`；影响行 > 0 推送 dashboardChanged（直接调 `PushService.publish`）；公开 `scan()` 供测试调用。逾期的 SQL 时间用 `Clock` 计算出阈值后作为参数传入，不用 `NOW()`（便于测试）。

## 3 测试

- 单元：`OrderRulesTest`、`RecycleRulesTest`——8 条规则逐条覆盖守卫失败码（2002/4005/3001/4007/4009/4010）与 action（订单字段、remark、追加一次、push 与 stock 清单）。
- 集成（重点）：
  - `PickupFlowIT`：取袋 → 启用（PICKUP）→ 申报归还 → 站管回收（T06）→ 订单 FINISHED、`use_count+1`、袋 RECYCLING、详情时间线 4 条。消毒一步属 P3-C，本测试到 RECYCLING 为止。
  - `SendFlowIT`：寄件启用 → 运单号重复 4007（另一订单同公司同号）→ 收件人手机号库中为掩码 → 直接回收（IN_USE → T06）。
  - `CancelAndUnusedIT`：撤回 T03 → 袋 IDLE、库存 +1；未使用回收 T07 → 跨站 `station_id` 改为确认站。
  - `BorrowGuardsIT`：额度 C-01 满 → 4004 且 Redis 库存已补偿（读 `sems:stock:{id}` 与 DB COUNT 一致）；同一 `clientRequestId` 重放返回同一订单；他人订单撤回 2002；站点停用 4009；袋不在 IDLE → 4001 且审计 DENIED。
  - `LostIT`：未到 C-04 → 4010（用 `@MockitoSpyBean`/可替换 `Clock` 推进时间，或直接用 SQL 把 `borrowed_at` 改早）；确认遗失 → 订单 LOST；站点扫码找回 T08 → 袋 RECYCLING、`lost_reason` 追加一次（第二次找回需先走消毒等，不必测）。
  - `OrderQueryIT`：`GET /orders` 每个筛选字段至少一条断言；站管只能看本站相关；`OverdueScanJob.scan()` 置位后 `overdue=true` 能查到。
