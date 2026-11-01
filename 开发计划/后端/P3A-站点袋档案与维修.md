# P3-A module.station + module.bag + module.maintenance（17 个端点；规则 T00、T01、T11、T12、T13）

先读 `P3-00-业务模块共同约定.md`。SDS 重点：5.2.2（扫码查袋）、5.3.2（站点与库存）、5.4.1~5.4.4、5.4.6、7.4。

## 1 module.station（A13~A18）

- `GET /stations`（登录）：含 `available`（DB COUNT，不读 Redis）；USER 只见启用站点。
- `POST /stations`、`PUT /stations/{id}`（平台）：`station_code`、`name` 唯一 → 3003；`warn_threshold ≥ 0`。审计 `STATION/CREATE|UPDATE`。
- `PUT /stations/{id}/status`（平台）：停用前置 4011（SDS 5.3.2）；审计 `STATION/CHANGE_STATUS`。
- `GET /stations/{id}/inventory`（平台 / 本站站管，他站 2002）：各状态数量（8 个状态缺失补 0）、`available`、`belowWarning`。
- `GET /stations/warnings`（平台）：启用站点中 `available < warn_threshold`，一条聚合 SQL。
- 对外（给其他组读）的只读方法放 `StationService`：`isEnabled(id)`、`requireEnabled(id)`（不存在 3002、停用 4009）。其他组可能直接读 `StationMapper`，你不要改 `Station` 实体与 `StationMapper` 已有签名，只追加方法。

## 2 module.bag（A19~A25）

- `POST /bags/batch`（平台，T00）：SDS 5.4.2；`count` 1~C-08；站点启用（4009，作为 T00 的 guard）；`max_use_count` = C-06；批次号 `SerialNoGenerator.next("BB", ...)`；流水号：JVM `ReentrantLock`（按 `spec+yyMM` 分锁）+ 事务内 `SELECT MAX(bag_code) ... WHERE bag_code LIKE 'SJB-M-2611-%'` 取最大流水 +1；超 99999 → 3001"本月该规格流水号已用尽"。外层 `@Transactional` 内逐只 `fire(code, CREATE, op, new CreateBagPayload(...))`，任一失败整批回滚。返回 `{batchNo, count, bagCodes[]}`。审计 `BAG/BATCH_CREATE`。
  - 注意 `@Transactional` 与锁的顺序：锁要包住整个事务（先加锁再开事务、提交后释放），否则并发建档会读到同一最大值。做法：Controller → `BagService.batchCreate`（加锁）→ 调用另一个 Bean 的 `@Transactional` 方法。
- `GET /bags`（平台/站管）：筛选 `stationId`、`status`、`spec`、`batchNo`、`bagCode`；站管强制本站；排序白名单 `createdAt→created_at`、`bagCode→bag_code`、`useCount→use_count`。
- `GET /bags/{bagCode}`（登录）：`@ValidBagCode` + `@RateLimit` 扫码查袋（C-14 scan，按用户）；USER 只返回 `{bagCode, spec, status, stationId, stationName, borrowable}`；平台/站管返回完整档案（站管查他站袋也只给最小信息还是 2002？——按基线"登录"可看，站管看他站袋返回最小信息，不报错）。
- `GET /bags/{bagCode}/trace`（平台 / 本站站管）：SDS 5.4.4 时间线，含站点名、操作人昵称与角色。
- `GET /bags/{bagCode}/qrcode`（平台 / 本站站管）、`GET /bags/qrcodes?batchNo=`（平台）：SDS 7.4.3 规格；ZIP 审计 `BAG/DOWNLOAD_QRCODE`（GET 也审计）。二进制接口出错须返回 JSON 错误体——实现方式：先完成全部校验与查询，再开始写响应流。
- `POST /bags/stock-in`（站管，T01）：`{bagCodes[]}`，`BatchExecutor`；审计 `BAG/STOCK_IN`。
- T00 规则：roles PLATFORM_ADMIN；guard 站点启用 4009；stock 无；push dashboardChanged。
- T01 规则：PENDING_IN→IDLE；roles STATION_ADMIN；guard `DataScopeChecker.requireOwnStation(bag.stationId)`（2002）；stock 本站 +1；push stockChanged + dashboardChanged。

## 3 module.maintenance（A26~A29；T11、T12、T13）

SDS 5.4.6 表格逐条实现。规则（roles 都是 STATION_ADMIN，guard 都先 `requireOwnStation`）：
- T11 IDLE→REPAIRING：description 必填 1~200（3001，在 DTO 校验）；action 写 `maintenance_record(REPAIR, OPEN, reporter_id)`；stock 本站 −1；推送 stockChanged。
- T12 REPAIRING→RECYCLING：guard 必须存在该袋 OPEN 维修记录，否则 **4001**；action 关闭为 CLOSED/REPAIRED，`handler_id`、`closed_at`。
- T13 IDLE/RECYCLING/REPAIRING→SCRAPPED（3 条规则同编号）：reason 必填；action 新写 `maintenance_record(SCRAP, CLOSED, SCRAPPED)`，若有 OPEN 记录也关闭为 CLOSED/SCRAPPED；前态 IDLE 时 stock −1 并推送 stockChanged。
- 流转日志 `ref_type=MAINTENANCE`、`ref_no`=维修记录 id。
- `GET /maintenance-records`（平台/站管）：筛选 `type`、`status`、`bagCode`、`beginTime/endTime`；站管限本站。
- 审计 `BAG/REPAIR|REPAIR_COMPLETE|SCRAP`（SDS 7.6.6 归在 BAG 模块）。
- **P3-C 的 T10 也会写 `maintenance_record`（OPEN）**：你提供 `MaintenanceRecordWriter`（或在 `MaintenanceService` 里）一个公开方法 `openRepair(bagId, bagCode, stationId, description, reporterId)` 供其复用；P3-C 若在你完成前需要，会直接用 `MaintenanceRecordMapper` 插入，两种都允许。

## 4 测试

- 单元：`BagRulesTest`、`MaintenanceRulesTest`（每条规则：角色、2002、业务守卫码、action 写入内容、stock 调整、push）。
- 集成：`StationIT`（CRUD、3003、停用 4011、库存视图、预警）、`BagIT`（批量建档 → 袋码校验位正确且连续、二维码 PNG 尺寸 300×340、ZIP 条目数；站管入库 → 库存 +1 且流水方向 IN；他站站管入库 2002；USER 扫码最小信息；非法袋码 3001 不查库）、`MaintenanceIT`（报修 → 修复 → RECYCLING；无 OPEN 记录修复 4001；三种前态报废）。
- 并发小测：两个线程同时对同规格建档 50 只，袋码无重复（`bag_code` 唯一，且流水连续不冲突）。
