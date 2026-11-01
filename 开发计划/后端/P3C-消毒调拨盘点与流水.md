# P3-C module.disinfect + module.allocation + module.inventory + 出入库流水（12 个端点；规则 T09、T10、T14、T15、T17）

先读 `P3-00-业务模块共同约定.md`。SDS 重点：4.6（基线）、5.3.2（流水）、5.3.4、5.3.5、5.4.5。

## 1 module.disinfect（A40、A41；T09、T10）

- `POST /disinfections`（站管）：`{method, items:[{bagCode, result, defectDesc}]}`；`method`、`result` 为 Java enum（`DisinfectMethod` 枚举放 `module.disinfect`，取值 C-16；未知值 3001）；批量校验用 `BatchExecutor.validateCodes`（取 items 的 bagCode 列表）；批次号 `SerialNoGenerator.next("DS", ...)` 整个请求共用；响应 `{batchNo, total, success, failed, items}`（在 `BatchResult` 基础上加 batchNo，自建 VO）。审计 `DISINFECT/SUBMIT`。
- T09 RECYCLING→IDLE（STATION_ADMIN）：guard `requireOwnStation`、`use_count < max_use_count`（4006）；action 写 `disinfect_record(PASS)`；stock 本站 +1；ref_type DISINFECT、ref_no 批次号。
- T10 RECYCLING→REPAIRING：guard 本站、`defectDesc` 非空（3001，逐袋失败而不是整单，放在 guard 里）；action 写 `disinfect_record(FAIL, defect_desc)` + `maintenance_record(REPAIR, OPEN, description=defectDesc)`（若 P3-A 的 `MaintenanceService.openRepair` 已存在就调用，否则直接用 `MaintenanceRecordMapper` 插入）。
- 只有转移成功的袋落记录（记录写在 action 内，自然满足）。
- `GET /disinfections`（平台/站管）：筛选 `batchNo`、`bagCode`、`result`、`method`、时间；站管限本站。

## 2 module.allocation（A44~A50；T14、T15、T17）

严格照 SDS 5.3.5 全部 SQL 与守卫（条件更新保证 shipped_count < planned_count；明细 UK 防重复；收尾判定 `tryComplete`）。补充：
- 载荷 `AllocationPayload(allocationId)`；日志 `ref_type=ALLOCATION, ref_no=allocation_no`。
- T14 IDLE→TRANSFERRING（STATION_ADMIN）：guard 顺序：单存在 3002 → 操作者站=源站 2002 → 状态 CREATED/IN_TRANSIT 且 `dispatch_finished=0`（4008）→ 袋属源站 2002；action 条件更新 + 插明细；stock 源站 −1。
- T15 TRANSFERRING→IDLE（STATION_ADMIN）：guard 操作者站=目标站 2002、明细为 SHIPPED 4008；patch `(目标站, 0)`；action 明细→RECEIVED（条件更新 0 行 4008）、`received_count+1`、`tryComplete`；stock 目标站 +1。
- T17 TRANSFERRING→LOST（PLATFORM_ADMIN）：guard 明细 SHIPPED（4008）、`now − shipped_at ≥ C-05`（4010）；action 明细→LOST、`tryComplete`。
- `POST /allocations/{id}/dispatch` `{bagCodes[], finish}`：先 BatchExecutor 逐袋 fire；`finish=true` 时再执行 `dispatch_finished=1`（要求 `shipped_count ≥ 1`，否则 4008）+ `tryComplete`，这一步自身一个小事务；`bagCodes` 可为空当且仅当 `finish=true`（只点"出库完成"）——这是对 `validateCodes`"空清单 3001"的例外，自己处理并在报告说明。
- 创建：两站存在且启用 4009、同站 3001；`allocation_no` 用 `SerialNoGenerator.next("AL", ...)`。取消：SDS 条件更新。
- 列表/详情：站管限本站为源或目标（详情他站 2002）；详情含明细列表。
- 审计 `ALLOCATION/CREATE|DISPATCH|RECEIVE|CANCEL|CONFIRM_LOST`。

## 3 module.inventory（A42、A43）

SDS 5.3.4 原样：无状态转移；`diff_detail` JSON（Jackson 序列化 `{missing:[{bagCode}], extra:[{bagCode, status, stationId}]}`，库中不存在的 status 记 `NOT_FOUND`）；`check_no` 用 `IC`。返回差异结果对象（不是批量信封）。审计 `INVENTORY/SUBMIT`。列表：平台全部、站管本站，含差异详情。

## 4 出入库流水（A51）

`GET /stock-records`（平台/站管）：放 `module.bag` 以外的位置以免与 P3-A 冲突——建 `module.stockrecord`（controller/service/dto）；查 `bag_transfer_log WHERE stock_direction <> 'NONE'`，筛选 `direction`、`event`、`bagCode`、`beginTime/endTime`、`stationId`（站管强制本站）；用 `statemachine.BagTransferLogMapper` 只读查询（Wrapper 查询即可，不加写方法）。

## 5 测试

- 单元：`DisinfectRulesTest`、`AllocationRulesTest`（守卫码顺序、action、tryComplete 各分支）、`InventoryServiceTest`（missing/extra/NOT_FOUND 计算）。
- 集成：
  - `DisinfectIT`：PASS → IDLE 且库存 +1；`use_count = max_use_count` → 4006 留在 RECYCLING；FAIL 无描述 → 该袋 3001、其余袋成功；FAIL → REPAIRING 且有 OPEN 维修记录。
  - `AllocationIT`：建单（计划 2）→ 源站分两次出库（第 3 只 4008）→ 他站站管出库 2002 → finish → 目标站核收 1 只（单仍 IN_TRANSIT）→ 另 1 只在途遗失未到 C-05 → 4010，推进时间后 T17 → 单 COMPLETED；取消已有明细的单 → 4008；停用站建单 → 4009。
  - `InventoryIT`：账面 3、实盘含 2 只本站 IDLE + 1 只他站袋 + 1 个不存在码 → missing 1、extra 2、diff 3；盘点后袋状态不变。
  - `StockRecordIT`：方向、事件、袋码、时间筛选各一条断言；站管传他站 `stationId` 被忽略。
