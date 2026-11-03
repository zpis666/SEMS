# 接口回归用例一览（SEMS v1.0.0，T1）

由 `tests/api/run.mjs` 生成；证据目录 `20261103-203934`。结果：通过 251 / 失败 0 / 用例 251；端点覆盖 57 / 57。

| 用例 | 标题 | 端点 | 结果 | 断言数 |
| --- | --- | --- | --- | --- |
| API-健康-01 | 健康检查：匿名 200，响应体恰为 {"status":"UP"}（不暴露版本） | GET /api/health | 通过 | 4 |
| API-健康-02 | 健康检查：带无效令牌仍放行（匿名接口） | GET /api/health | 通过 | 2 |
| API-健康-03 | 不存在的路由 → 不返回业务数据（404，且不含堆栈） | — | 通过 | 2 |
| API-健康-04 | 健康检查：不支持的方法（POST）→ 不返回 200，业务码 3001（400） | GET /api/health | 通过 | 2 |
| API-准备-01 | 平台管理员 api-admin 登录（令牌全程复用） | POST /api/v1/auth/login<br>GET /api/v1/auth/captcha | 通过 | 4 |
| API-准备-02 | 查询种子站点 ST001 / ST002（均为启用） | GET /api/v1/stations | 通过 | 6 |
| API-准备-03 | 东区站管（种子账号，ST001）初始口令 → 1006 → 改密 → 正常 | POST /api/v1/auth/login<br>PUT /api/v1/users/me/password<br>GET /api/v1/bags<br>POST /api/v1/users/{id}/password-reset | 通过 | 8 |
| API-准备-04 | 西区站管（种子账号，ST002）初始口令 → 1006 → 改密 → 正常 | POST /api/v1/auth/login<br>PUT /api/v1/users/me/password<br>GET /api/v1/bags<br>POST /api/v1/users/{id}/password-reset | 通过 | 8 |
| API-准备-05 | 演示用户（种子账号）初始口令 → 1006 → 改密 → 正常 | POST /api/v1/auth/login<br>PUT /api/v1/users/me/password<br>GET /api/v1/bags<br>POST /api/v1/users/{id}/password-reset | 通过 | 7 |
| API-准备-06 | 新建本轮站点 C（启用）与站点 D（停用） | POST /api/v1/stations<br>GET /api/v1/stations<br>PUT /api/v1/stations/{id}/status | 通过 | 8 |
| API-准备-07 | 站点 C 站管：平台建档 → 初始口令 → 1006 → 改密 → 正常 | POST /api/v1/users<br>POST /api/v1/auth/login<br>PUT /api/v1/users/me/password | 通过 | 6 |
| API-准备-08 | 站点 C 建档 4 只（M）并由 C 站管入库，形成本轮 IDLE 基准 | POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in<br>GET /api/v1/stations/{id}/inventory | 通过 | 3 |
| API-回收-01 | 建立袋池：ST001 建档入库 8 只（L） | POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in | 通过 | 1 |
| API-回收-02 | 主链（跨站）：取袋 → 启用 → 申报归还至 ST002；西区待回收清单含该订单（手机号掩码） | POST /api/v1/orders<br>POST /api/v1/orders/{orderNo}/start<br>POST /api/v1/orders/{orderNo}/return<br>GET /api/v1/recycles/pending | 通过 | 12 |
| API-回收-03 | 回收确认（T06，跨站：西区确认、借出自东区）：袋 RECYCLING、订单 FINISHED、站点归西区、复用次数 +1 | POST /api/v1/recycles | 通过 | 10 |
| API-回收-04 | 未使用回收（T07）：订单 PENDING_USE → 袋回 IDLE（归确认站）、订单 CANCELLED、复用次数不计、本站库存 +1 | POST /api/v1/recycles | 通过 | 9 |
| API-回收-05 | 已用回收（T06，使用中直接回收）：订单 IN_USE 未申报亦可由站点回收 → FINISHED，复用次数 +1 | POST /api/v1/recycles | 通过 | 7 |
| API-回收-06 | 寄件主链（站点直投回收）：SEND 启用 → 归还至本站 ST001 → 本站回收 → RECYCLING | POST /api/v1/orders<br>POST /api/v1/orders/{orderNo}/start<br>POST /api/v1/orders/{orderNo}/return<br>POST /api/v1/recycles | 通过 | 10 |
| API-回收-07 | 批量回收（逐袋结果）：IDLE 无订单 → 4001；不存在 → 3002；合格项仍成功 | POST /api/v1/recycles | 通过 | 12 |
| API-回收-07b | 批量回收：清单含校验位错误的袋码 → 整单 3001（400），合格袋不被处理 | POST /api/v1/recycles<br>POST /api/v1/orders<br>POST /api/v1/orders/{orderNo}/start | 通过 | 11 |
| API-回收-08 | 回收：批量超过 C-07（101 只）→ 3001（400） | POST /api/v1/recycles | 通过 | 2 |
| API-回收-09 | 回收：空清单 → 3001（400） | POST /api/v1/recycles | 通过 | 2 |
| API-回收-10 | 回收：用户令牌 → 2001（403） | POST /api/v1/recycles | 通过 | 2 |
| API-回收-11 | 找回（T08）：丢失订单 → 确认站回收，袋 RECYCLING，订单保持 LOST 且备注"已找回"仅追加一次 | POST /api/v1/orders/{orderNo}/lost<br>POST /api/v1/recycles<br>GET /api/v1/orders/{orderNo} | 通过 | 11 |
| API-回收-12 | 找回后再次回收同袋（已是 RECYCLING）→ 逐袋 4001（批量接口 HTTP 200 + 逐袋结果） | POST /api/v1/recycles | 通过 | 4 |
| API-回收-13 | 待回收清单：借出→西区申报后可见；东区站管查看不含西区待办；用户令牌 → 2001 | GET /api/v1/recycles/pending<br>POST /api/v1/orders/{orderNo}/return | 通过 | 10 |
| API-回收-14 | 持有订单数核对：回收/撤回/遗失完成后用户在持数与数据库一致 | GET /api/v1/orders/mine | 通过 | 1 |
| API-审计-01 | 审计日志（平台）：字段齐全；结果取值仅 SUCCESS/FAIL/DENIED | GET /api/v1/audit-logs | 通过 | 5 |
| API-审计-02 | 安全事件 DENIED：本轮的 1001/2001/2002/4001 均以 result=DENIED 落审计（基线 7）；DENIED 行的错误码均为业务码 | GET /api/v1/audit-logs | 通过 | 7 |
| API-审计-03 | 登录失败可追溯：module=AUTH、action=LOGIN、result=FAIL 含 1002/1004/1005 | GET /api/v1/audit-logs | 通过 | 6 |
| API-审计-04 | 脱敏：登录审计的入参不含明文口令；target 不含完整手机号 | GET /api/v1/audit-logs | 通过 | 4 |
| API-审计-05 | 筛选生效：module=AUTH 全部为 AUTH；userId 筛选仅该用户；pageSize=101 → 3001 | GET /api/v1/audit-logs | 通过 | 8 |
| API-审计-06 | 审计日志：站管令牌 → 2001（403） | GET /api/v1/audit-logs | 通过 | 2 |
| API-巡检-01 | 数据一致性巡检（INV-2~INV-8）：全部查询无违例行 | — | 通过 | 1 |
| API-流水-01 | 准备：东区建档入库 1 只（S）并报废 → 流水含 STOCK_IN（IN）与 SCRAP（OUT），不含 CREATE | POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in<br>POST /api/v1/bags/{bagCode}/scrap | 通过 | 3 |
| API-流水-02 | 出入库流水（平台）：袋码筛选 → 2 条（STOCK_IN IN、SCRAP OUT），CREATE 不计入 | GET /api/v1/stock-records | 通过 | 5 |
| API-流水-03 | 出入库流水：方向筛选 IN / OUT 生效；方向 NONE 无流水 | GET /api/v1/stock-records | 通过 | 4 |
| API-流水-04 | 出入库流水：事件 event 筛选生效（SCRAP）；时间窗口筛选生效 | GET /api/v1/stock-records | 通过 | 3 |
| API-流水-05 | 出入库流水：站点筛选生效（东区全部属于东区） | GET /api/v1/stock-records | 通过 | 5 |
| API-流水-06 | 出入库流水：pageSize=101 → 3001；用户令牌 → 2001；站管传他站 stationId 不返回他站数据 | GET /api/v1/stock-records | 通过 | 7 |
| API-消毒-01 | 准备 3 只 RECYCLING 袋（IDLE → 报修 T11 → 修复完成 T12 → RECYCLING） | POST /api/v1/bags/{bagCode}/repair<br>POST /api/v1/bags/{bagCode}/repair-complete | 通过 | 15 |
| API-消毒-02 | 消毒登记（UV）逐袋：一只合格（回 IDLE，本站库存 +1），一只不合格（REPAIRING + OPEN 维修记录） | POST /api/v1/disinfections | 通过 | 10 |
| API-消毒-03 | 消毒登记：不合格但缺陷说明为空 → 该只为 3001，其余不受影响（袋仍 RECYCLING） | POST /api/v1/disinfections | 通过 | 2 |
| API-消毒-04 | 消毒登记：方法非法（PLASMA）→ 3001（400） | POST /api/v1/disinfections | 通过 | 2 |
| API-消毒-05 | 消毒登记：非 RECYCLING 袋（REPAIRING）做合格登记 → 逐袋 4001 | POST /api/v1/disinfections | 通过 | 4 |
| API-消毒-06 | 消毒登记：批量超过 C-07（101 只）→ 3001（400） | POST /api/v1/disinfections | 通过 | 2 |
| API-消毒-07 | 消毒登记：西区站管消毒东区袋 → 逐袋 2002（水平越权）；平台令牌 → 2001 | POST /api/v1/disinfections | 通过 | 4 |
| API-消毒-08 | 消毒记录查询：batchNo / bagCode / result / method / stationId / 时间窗口 逐项生效 | GET /api/v1/disinfections | 通过 | 9 |
| API-消毒-09 | 消毒记录：pageSize=101 → 3001；用户令牌 → 2001；站管查他站记录数据范围 | GET /api/v1/disinfections | 通过 | 7 |
| API-消毒-10 | 复用上限（C-06 / 4006）：一只袋 50 轮真实循环（取袋→启用→归还→回收→消毒合格）；第 50 次消毒合格 → 4006 | POST /api/v1/bags/batch<br>POST /api/v1/orders<br>POST /api/v1/orders/{orderNo}/start<br>POST /api/v1/orders/{orderNo}/return<br>POST /api/v1/recycles<br>POST /api/v1/disinfections | 通过 | 6 |
| API-消毒-11 | 报废（T13）：复用已达上限的 RECYCLING 袋 → SCRAPPED | POST /api/v1/bags/{bagCode}/scrap | 通过 | 4 |
| API-用户-01 | 本人信息（平台管理员） | GET /api/v1/users/me | 通过 | 4 |
| API-用户-02 | 修改昵称（PUT /users/me）后可读回 | PUT /api/v1/users/me<br>GET /api/v1/users/me | 通过 | 3 |
| API-用户-03 | 修改昵称超长（21 字）→ 3001（400） | PUT /api/v1/users/me | 通过 | 2 |
| API-用户-04 | 修改密码：旧密码错误 → 1002（401） | PUT /api/v1/users/me/password | 通过 | 2 |
| API-用户-05 | 修改密码：新旧密码相同 → 3001（400） | PUT /api/v1/users/me/password | 通过 | 2 |
| API-用户-06 | 修改密码：新密码不合规（纯数字）→ 3001（400） | PUT /api/v1/users/me/password | 通过 | 2 |
| API-用户-07 | 修改密码成功：token_version+1，旧令牌 → 1001；新密码可登录 | PUT /api/v1/users/me/password<br>GET /api/v1/users/me<br>POST /api/v1/auth/login | 通过 | 5 |
| API-用户-08 | 用户列表：分页结构 records/total/pageNum/pageSize | GET /api/v1/users | 通过 | 6 |
| API-用户-09 | 用户列表：pageSize=101 → 3001（C-09 上限 100） | GET /api/v1/users | 通过 | 2 |
| API-用户-10 | 用户列表筛选 role=USER：结果全部为 USER | GET /api/v1/users | 通过 | 4 |
| API-用户-11 | 用户列表筛选 status=DISABLED：新注册后禁用，结果含该号且手机号掩码 | GET /api/v1/users<br>PUT /api/v1/users/{id}/status<br>POST /api/v1/auth/register | 通过 | 10 |
| API-用户-12 | 用户列表筛选 phone：精确命中，手机号掩码 | GET /api/v1/users | 通过 | 4 |
| API-用户-13 | 用户列表：站管令牌 → 2001（403） | GET /api/v1/users | 通过 | 2 |
| API-用户-14 | 创建站管（绑定 ST002）：返回一次性初始口令，手机号掩码 | POST /api/v1/users | 通过 | 4 |
| API-用户-15 | 创建用户：手机号已存在 → 3003（409） | POST /api/v1/users | 通过 | 2 |
| API-用户-15b | 创建用户：角色 USER → 3001（接口仅创建站管/平台管理员，基线 6） | POST /api/v1/users | 通过 | 2 |
| API-用户-16 | 创建站管：未指定站点 → 3001（站管必须绑定站点） | POST /api/v1/users | 通过 | 2 |
| API-用户-17 | 创建用户：站管令牌 → 2001（403） | POST /api/v1/users | 通过 | 2 |
| API-用户-18 | 修改用户（只改昵称）：token_version 不变，旧令牌仍有效 | PUT /api/v1/users/{id} | 通过 | 5 |
| API-用户-19 | 修改用户（改绑站点）→ token_version+1：站管旧令牌 → 1001 | PUT /api/v1/users/{id}<br>POST /api/v1/users | 通过 | 6 |
| API-用户-20 | 修改用户：不存在 → 3002（404） | PUT /api/v1/users/{id} | 通过 | 2 |
| API-用户-21 | 启用/禁用：重新启用待禁用用户 → 列表显示 ENABLED | PUT /api/v1/users/{id}/status | 通过 | 3 |
| API-用户-22 | 禁用自己 → 3001（不得禁用自己） | PUT /api/v1/users/{id}/status | 通过 | 2 |
| API-用户-23 | 启停：状态值非法 → 3001（400） | PUT /api/v1/users/{id}/status | 通过 | 2 |
| API-用户-24 | 启停：用户不存在 → 3002（404） | PUT /api/v1/users/{id}/status | 通过 | 2 |
| API-用户-25 | 重置初始口令：用户不存在 → 3002（404） | POST /api/v1/users/{id}/password-reset | 通过 | 2 |
| API-用户-26 | 重置初始口令：站管令牌 → 2001（403） | POST /api/v1/users/{id}/password-reset | 通过 | 2 |
| API-用户-27 | 重置初始口令成功：旧令牌失效；新初始口令登录后须改密（业务接口 1006，/users/me 放行） | POST /api/v1/users/{id}/password-reset<br>POST /api/v1/auth/login<br>GET /api/v1/bags<br>PUT /api/v1/users/me/password | 通过 | 12 |
| API-盘点-01 | 盘点（全部一致）：扫描站点 C 全部 IDLE 袋 → 账面 = 实盘，无差异 | POST /api/v1/inventory-checks | 通过 | 8 |
| API-盘点-02 | 盘点（盘亏）：少扫一只 → missing 列出该袋；该袋状态仍 IDLE（盘点不自动改状态） | POST /api/v1/inventory-checks | 通过 | 6 |
| API-盘点-03 | 盘点（盘盈）：多扫一只非本站 IDLE 袋（东区）→ extra 列出该袋及其状态/站点；该袋不改动 | POST /api/v1/inventory-checks | 通过 | 8 |
| API-盘点-04 | 盘点不产生流转：提交前后各袋流转日志条数不变，且站点库存不变 | POST /api/v1/inventory-checks<br>GET /api/v1/bags/{bagCode}/trace | 通过 | 4 |
| API-盘点-05 | 盘点：批量超过 C-07（101 只）→ 3001（400）；袋码格式非法 → 3001（400） | POST /api/v1/inventory-checks | 通过 | 6 |
| API-盘点-06 | 盘点：平台令牌 → 2001（403） | POST /api/v1/inventory-checks | 通过 | 2 |
| API-盘点-07 | 盘点记录查询：stationId 筛选生效；含差异详情与账面/实盘/差异数；分页 | GET /api/v1/inventory-checks | 通过 | 8 |
| API-盘点-08 | 盘点记录查询：站管仅见本站；东区站管查站点 C → 收敛为本站（不泄露 C 的记录）；用户 → 2001 | GET /api/v1/inventory-checks | 通过 | 8 |
| API-站点-01 | 站点列表（平台）：含 ST001/ST002/本轮 C/D，可见停用站点，含可用库存字段 | GET /api/v1/stations | 通过 | 8 |
| API-站点-02 | 站点列表（用户）：只见启用站点 | GET /api/v1/stations | 通过 | 5 |
| API-站点-03 | 新建站点 E（启用） | POST /api/v1/stations | 通过 | 3 |
| API-站点-04 | 新建站点：站点名重复 → 3003（409） | POST /api/v1/stations | 通过 | 2 |
| API-站点-05 | 新建站点：预警阈值为负 → 3001（400） | POST /api/v1/stations | 通过 | 2 |
| API-站点-06 | 新建站点：站管令牌 → 2001（403） | POST /api/v1/stations | 通过 | 2 |
| API-站点-07 | 修改站点：地址与预警阈值生效 | PUT /api/v1/stations/{id} | 通过 | 4 |
| API-站点-08 | 修改站点：不存在 → 3002（404） | PUT /api/v1/stations/{id} | 通过 | 2 |
| API-站点-09 | 停用站点 C：本站仍有 IDLE 袋 → 4011（409） | PUT /api/v1/stations/{id}/status | 通过 | 2 |
| API-站点-10 | 停用空站点 E → 成功；列表显示 DISABLED | PUT /api/v1/stations/{id}/status | 通过 | 3 |
| API-站点-11 | 启停：状态值非法 → 3001（400） | PUT /api/v1/stations/{id}/status | 通过 | 2 |
| API-站点-12 | 启停：站点不存在 → 3002（404） | PUT /api/v1/stations/{id}/status | 通过 | 2 |
| API-站点-13 | 启用已停用的空站点 E（恢复） | PUT /api/v1/stations/{id}/status | 通过 | 3 |
| API-站点-14 | 站点库存（平台）：counts/available 与数据库 IDLE 计数一致，低于预警 | GET /api/v1/stations/{id}/inventory | 通过 | 7 |
| API-站点-15 | 站点库存（本站站管）：可查本站 | GET /api/v1/stations/{id}/inventory | 通过 | 3 |
| API-站点-16 | 站点库存：他站站管（西区）→ 2002（403，水平越权） | GET /api/v1/stations/{id}/inventory | 通过 | 2 |
| API-站点-17 | 站点库存：用户令牌 → 2001（403） | GET /api/v1/stations/{id}/inventory | 通过 | 2 |
| API-站点-18 | 低库存预警（平台）：含 C；每项 available < warnThreshold | GET /api/v1/stations/warnings | 通过 | 4 |
| API-站点-19 | 低库存预警：站管令牌 → 2001（403） | GET /api/v1/stations/warnings | 通过 | 2 |
| API-站点-20 | 站点列表：无令牌 → 1001（401） | GET /api/v1/stations | 通过 | 2 |
| API-统计-01 | 看板 KPI（平台）：字段齐全；袋总数随建档增长（前后增量 ≥ 本轮建档数）；状态分布之和 = 袋总数 | GET /api/v1/stats/overview<br>POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in | 通过 | 10 |
| API-统计-02 | 看板 KPI：站管令牌 → 2001（403） | GET /api/v1/stats/overview | 通过 | 2 |
| API-统计-03 | 订单趋势：默认 days=30（C-25）→ 日期与三条序列各 30 项 | GET /api/v1/stats/order-trend | 通过 | 6 |
| API-统计-04 | 订单趋势：days 取边界 1 与 90 → 长度分别为 1 与 90 | GET /api/v1/stats/order-trend | 通过 | 6 |
| API-统计-05 | 订单趋势：days=0 / 91 / 非数字 → 3001（400） | GET /api/v1/stats/order-trend | 通过 | 6 |
| API-统计-06 | 周转率（各站）：默认 30 天；每站 turnover = finishedCount ÷ circulatingCount（分母 0 记 0）；含 ST001 | GET /api/v1/stats/turnover | 通过 | 4 |
| API-统计-07 | 周转率：days 边界 1 通过；0 / 91 → 3001（400） | GET /api/v1/stats/turnover | 通过 | 6 |
| API-统计-08 | 库存分布（平台）：stations 与 series 结构；每条序列长度 = 站点数；状态取自八种袋状态 | GET /api/v1/stats/stock-distribution | 通过 | 5 |
| API-统计-09 | 库存分布 / 周转率 / 订单趋势：站管令牌 → 2001（403） | GET /api/v1/stats/stock-distribution<br>GET /api/v1/stats/turnover<br>GET /api/v1/stats/order-trend | 通过 | 6 |
| API-袋-01 | 批量建档（ST001，L，3 只）：批次号、袋码格式与校验位正确，状态 PENDING_IN | POST /api/v1/bags/batch | 通过 | 10 |
| API-袋-02 | 批量建档：超过 C-08（201 只）→ 3001（400） | POST /api/v1/bags/batch | 通过 | 2 |
| API-袋-03 | 批量建档：规格非法（XL）→ 3001（400） | POST /api/v1/bags/batch | 通过 | 2 |
| API-袋-04 | 批量建档：站点不存在 → 3002（404） | POST /api/v1/bags/batch | 通过 | 2 |
| API-袋-05 | 批量建档：站管令牌 → 2001（403） | POST /api/v1/bags/batch | 通过 | 2 |
| API-袋-06 | 批量建档：恰好 C-08 上限 200 只（ST002，用于二维码 ZIP 条目数核对） | POST /api/v1/bags/batch | 通过 | 4 |
| API-袋-07 | 按批次下载二维码 ZIP：条目数 = 批次内袋数（≤ C-08 时）；批次超过 200 只时按 C-08 拒绝 | GET /api/v1/bags/qrcodes | 通过 | 5 |
| API-袋-08 | 按批次下载二维码：批次不存在 → 3002（404） | GET /api/v1/bags/qrcodes | 通过 | 2 |
| API-袋-09 | 按批次下载二维码：站管令牌 → 2001（403） | GET /api/v1/bags/qrcodes | 通过 | 2 |
| API-袋-10 | 单袋二维码 PNG：魔数 89 50 4E 47，Content-Type image/png | GET /api/v1/bags/{bagCode}/qrcode | 通过 | 4 |
| API-袋-11 | 单袋二维码：袋码校验位错误 → 3001（JSON 错误体） | GET /api/v1/bags/{bagCode}/qrcode | 通过 | 2 |
| API-袋-12 | 单袋二维码：格式合法但不存在 → 3002（404） | GET /api/v1/bags/{bagCode}/qrcode | 通过 | 2 |
| API-袋-13 | 袋详情（平台）：状态 PENDING_IN、站点名、不可取、C-06 复用上限 50 | GET /api/v1/bags/{bagCode} | 通过 | 8 |
| API-袋-14 | 袋详情（用户扫码）：只返回最小信息（不含复用次数、批次、ID、时间戳） | GET /api/v1/bags/{bagCode} | 通过 | 10 |
| API-袋-15 | 袋详情：袋码不存在 → 3002（404）；袋码格式非法 → 3001（400） | GET /api/v1/bags/{bagCode} | 通过 | 4 |
| API-袋-16 | 流转追溯：新建袋仅一条 CREATE 日志（from_status 为空） | GET /api/v1/bags/{bagCode}/trace | 通过 | 3 |
| API-袋-17 | 流转追溯：他站站管（西区）→ 2002（403） | GET /api/v1/bags/{bagCode}/trace | 通过 | 2 |
| API-袋-18 | 新袋入库（T01）：ST001 站管入库 3 只 → IDLE；本站可用库存 +3；追溯出现 STOCK_IN | POST /api/v1/bags/stock-in | 通过 | 10 |
| API-袋-19 | 新袋入库（批量部分失败）：合格项成功；已 IDLE → 4001；他站袋 → 2002；不存在 → 3002 | POST /api/v1/bags/stock-in | 通过 | 14 |
| API-袋-19b | 新袋入库：清单含校验位错误的袋码 → 整单 3001（400），合格袋不被处理 | POST /api/v1/bags/stock-in | 通过 | 5 |
| API-袋-20 | 新袋入库：超过 C-07（101 只）→ 3001（400） | POST /api/v1/bags/stock-in | 通过 | 2 |
| API-袋-21 | 新袋入库：平台令牌 → 2001（403） | POST /api/v1/bags/stock-in | 通过 | 2 |
| API-袋-22 | 报修（T11）：IDLE → REPAIRING；生成 OPEN 维修记录；本站库存 −1 | POST /api/v1/bags/{bagCode}/repair<br>GET /api/v1/maintenance-records | 通过 | 5 |
| API-袋-23 | 报修：破损描述为空 → 3001（400） | POST /api/v1/bags/{bagCode}/repair | 通过 | 2 |
| API-袋-24 | 报修：袋为 PENDING_IN（非 IDLE）→ 4001（409） | POST /api/v1/bags/{bagCode}/repair | 通过 | 2 |
| API-袋-25 | 报修：他站站管（西区）操作 ST001 的袋 → 2002（403） | POST /api/v1/bags/{bagCode}/repair | 通过 | 2 |
| API-袋-26 | 修复完成（T12）：REPAIRING → RECYCLING（须重新消毒）；维修记录 CLOSED / REPAIRED | POST /api/v1/bags/{bagCode}/repair-complete | 通过 | 5 |
| API-袋-27 | 修复完成：袋为 IDLE（无 OPEN 维修记录）→ 4001（409） | POST /api/v1/bags/{bagCode}/repair-complete | 通过 | 2 |
| API-袋-28 | 报废（T13）：报废原因为空 → 3001（400） | POST /api/v1/bags/{bagCode}/scrap | 通过 | 2 |
| API-袋-29 | 报废（T13）：RECYCLING → SCRAPPED（终态） | POST /api/v1/bags/{bagCode}/scrap | 通过 | 3 |
| API-袋-30 | 报废（T13）：IDLE → SCRAPPED，本站可用库存 −1 | POST /api/v1/bags/{bagCode}/scrap | 通过 | 4 |
| API-袋-31 | 报废：已是 SCRAPPED → 4001（409） | POST /api/v1/bags/{bagCode}/scrap | 通过 | 2 |
| API-袋-32 | 维修报废记录：按类型/状态/袋码筛选生效 | GET /api/v1/maintenance-records | 通过 | 7 |
| API-袋-33 | 维修报废记录：时间窗口筛选（未来窗口 → 0 条）与站管本站限定 | GET /api/v1/maintenance-records | 通过 | 6 |
| API-袋-34 | 袋台账（平台）：stationId 筛选 → 全部属于该站 | GET /api/v1/bags | 通过 | 4 |
| API-袋-35 | 袋台账：status 筛选 → 全部为该状态（IDLE） | GET /api/v1/bags | 通过 | 4 |
| API-袋-36 | 袋台账：spec 筛选 → 全部为该规格 | GET /api/v1/bags | 通过 | 3 |
| API-袋-37 | 袋台账：batchNo 筛选 → 结果均属该批次且包含本轮 200 只（批次号重号时可多于 200，见发现） | GET /api/v1/bags | 通过 | 5 |
| API-袋-38 | 袋台账：bagCode 筛选 → 精确 1 条 | GET /api/v1/bags | 通过 | 4 |
| API-袋-39 | 袋台账：站管（东区）→ 仅本站；西区站管查 ST001 → 2002 | GET /api/v1/bags | 通过 | 6 |
| API-袋-40 | 袋台账：pageSize=101 → 3001；用户令牌 → 2001；排序字段不在白名单 → 3001 | GET /api/v1/bags | 通过 | 6 |
| API-袋-41 | 袋码校验位向量（基线 10.1）：本地计算与文档一致；服务端接受（不为 3001） | GET /api/v1/bags/{bagCode} | 通过 | 12 |
| API-袋-42 | 袋码校验位错误（格式正确）→ 3001（查库前校验） | GET /api/v1/bags/{bagCode} | 通过 | 2 |
| API-袋-43 | 库存一致性巡检（本模块）：ST002 大批次 200 只仍为 PENDING_IN，数据库计数核对 | GET /api/v1/bags | 通过 | 1 |
| API-袋-44 | 维修报废记录：pageSize=101 → 3001（400） | GET /api/v1/maintenance-records | 通过 | 2 |
| API-订单-01 | 建立袋池：ST001 建档并入库 12 只（L）→ 可用库存 +12 | POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in | 通过 | 2 |
| API-订单-02 | 扫码取袋（PICKUP）成功：订单 PENDING_USE，袋 DELIVERING，本站可用库存 −1，在持袋数 1 | POST /api/v1/orders<br>GET /api/v1/orders/mine | 通过 | 8 |
| API-订单-03 | 扫码取袋：同一袋已被取走 → 4001（409，无该状态转移登记） | POST /api/v1/orders | 通过 | 2 |
| API-订单-04 | 扫码取袋：袋码不存在 → 3002（404） | POST /api/v1/orders | 通过 | 2 |
| API-订单-05 | 扫码取袋：订单类型非法 / clientRequestId 非 UUID → 3001（400） | POST /api/v1/orders | 通过 | 4 |
| API-订单-06 | 扫码取袋：同一 clientRequestId 重试 → 回放同一订单（幂等，基线 5.2） | POST /api/v1/orders | 通过 | 4 |
| API-订单-07 | 扫码取袋：同一用户再取两只（SEND 与 PICKUP）→ 在持 3 只 | POST /api/v1/orders | 通过 | 5 |
| API-订单-08 | 扫码取袋：超过 C-01（在持已 3 只，第 4 只）→ 4004（409） | POST /api/v1/orders | 通过 | 3 |
| API-订单-09 | 扫码取袋：站管令牌 → 2001（403） | POST /api/v1/orders | 通过 | 2 |
| API-订单-10 | 并发同袋取袋（同一用户 5 路并发，同一袋）：仅 1 路成功，其余为 4001 / 4002 | POST /api/v1/orders | 通过 | 2 |
| API-订单-11 | 撤回（T03）：PENDING_USE → CANCELLED，袋回到 IDLE，本站可用库存 +1，在持袋数减 1 | POST /api/v1/orders/{orderNo}/cancel | 通过 | 6 |
| API-订单-12 | 扫码取袋（撤回后再取一只 PICKUP）→ 在持 3 只，订单 o4 用于后续启用/归还用例 | POST /api/v1/orders | 通过 | 3 |
| API-订单-13 | 启用登记（PICKUP）成功：PENDING_USE → IN_USE，袋状态仍 DELIVERING | POST /api/v1/orders/{orderNo}/start | 通过 | 4 |
| API-订单-14 | 撤回：订单已 IN_USE → 4005（409） | POST /api/v1/orders/{orderNo}/cancel | 通过 | 2 |
| API-订单-15 | 撤回：他人订单 → 2002（403，水平越权） | POST /api/v1/orders/{orderNo}/cancel | 通过 | 2 |
| API-订单-16 | 启用登记（SEND）：C-29 边界非法值（运单号 7/31 位、收件人 21 字、手机 10 位、快递公司枚举外）→ 均 3001，订单保持 PENDING_USE | POST /api/v1/orders/{orderNo}/start | 通过 | 13 |
| API-订单-17 | 启用登记（SEND）成功：运单号 12 位、手机号入库掩码；响应与明文不含完整手机号 | POST /api/v1/orders/{orderNo}/start<br>GET /api/v1/orders/{orderNo} | 通过 | 5 |
| API-订单-18 | 启用登记（SEND）：运单号（同公司）重复 → 4007（409） | POST /api/v1/orders/{orderNo}/start | 通过 | 4 |
| API-订单-19 | 启用登记（PICKUP）边界：parcelCount 0 / 11、pickupCodes 含非法字符 / 超 100 字符 → 均 3001 | POST /api/v1/orders/{orderNo}/start | 通过 | 9 |
| API-订单-20 | 启用登记（PICKUP）上界：parcelCount 10、pickupCodes 恰 100 字符 → 成功 | POST /api/v1/orders/{orderNo}/start | 通过 | 3 |
| API-订单-21 | 申报归还（T05）：IN_USE → RETURNING，记录归还站点 ST002 | POST /api/v1/orders/{orderNo}/return | 通过 | 6 |
| API-订单-22 | 申报归还：订单非 IN_USE（已 RETURNING）→ 4005（409） | POST /api/v1/orders/{orderNo}/return | 通过 | 2 |
| API-订单-23 | 申报归还：归还站点已停用（站点 D）→ 4009（409） | POST /api/v1/orders/{orderNo}/return | 通过 | 3 |
| API-订单-24 | 申报归还：归还站点不存在 → 3002（404） | POST /api/v1/orders/{orderNo}/return | 通过 | 2 |
| API-订单-25 | 申报归还：PENDING_USE 订单（未启用，并发用例中取得的订单）→ 4005（409） | POST /api/v1/orders/{orderNo}/return | 通过 | 4 |
| API-订单-26 | 我的订单：分页结构、holdingCount（PENDING_USE/IN_USE/RETURNING）、pageSize=101 → 3001 | GET /api/v1/orders/mine | 通过 | 6 |
| API-订单-27 | 我的订单：status / orderType 筛选生效 | GET /api/v1/orders/mine | 通过 | 6 |
| API-订单-27b | 我的订单：orderNo / bagCode 筛选生效（OrderQuery 声明的字段） | GET /api/v1/orders/mine | 通过 | 6 |
| API-订单-28 | 订单详情（本人）：状态、时间线含 BORROW / START_USE / DECLARE_RETURN | GET /api/v1/orders/{orderNo} | 通过 | 5 |
| API-订单-29 | 订单详情：他人（乙）→ 2002（403） | GET /api/v1/orders/{orderNo} | 通过 | 2 |
| API-订单-30 | 订单详情：平台可查；东区（借出站）相关站管可查；无关站管（站点 C）→ 2002 | GET /api/v1/orders/{orderNo} | 通过 | 6 |
| API-订单-31 | 订单详情：西区站管（申报归还站）可查 RETURNING 订单 | GET /api/v1/orders/{orderNo} | 通过 | 3 |
| API-订单-32 | 订单查询（平台）：orderNo / status / orderType 筛选逐项生效 | GET /api/v1/orders | 通过 | 6 |
| API-订单-33 | 订单查询（平台）：bagCode / stationId / 时间窗口筛选生效 | GET /api/v1/orders | 通过 | 4 |
| API-订单-34 | 订单查询（平台）：overdue 筛选可用（逾期为标记字段；本轮订单均未标记） | GET /api/v1/orders | 通过 | 5 |
| API-订单-35 | 订单查询：pageSize=101 → 3001；用户令牌 → 2001 | GET /api/v1/orders | 通过 | 4 |
| API-订单-36 | 订单查询（站管）：仅本站相关订单（借出/归还/回收站任一为本站） | GET /api/v1/orders | 通过 | 4 |
| API-订单-37 | 确认遗失（T16）：未满 C-04（14 天）→ 4010（409） | POST /api/v1/orders/{orderNo}/lost | 通过 | 2 |
| API-订单-38 | 确认遗失：原因为空 → 3001；站管令牌 → 2001 | POST /api/v1/orders/{orderNo}/lost | 通过 | 4 |
| API-订单-39 | 确认遗失成功（夹具：本轮订单 o2 取袋时间回拨 15 天，满足 C-04） | POST /api/v1/orders/{orderNo}/lost<br>GET /api/v1/orders/{orderNo} | 通过 | 6 |
| API-订单-40 | 确认遗失：订单已结束（已取消）→ 4005（409） | POST /api/v1/orders/{orderNo}/lost | 通过 | 2 |
| API-订单-41 | 并发 4002 观测记录：burst 结果（来自 API-订单-10） | POST /api/v1/orders | 通过 | 1 |
| API-订单-42 | Redis 库存闸门（4003 + 即时对账）：Redis 置 0 → 扫 IDLE 袋返回 4003，袋不变，随后 Redis 对账回 DB 计数 | POST /api/v1/orders | 通过 | 4 |
| API-订单-43 | 一致性：本模块末尾 u1 在持订单 = 2（o1 RETURNING、o4 IN_USE），与数据库一致 | GET /api/v1/orders/mine | 通过 | 2 |
| API-认证-01 | 图形验证码：返回 captchaId 与图片 | GET /api/v1/auth/captcha | 通过 | 4 |
| API-认证-02 | 注册（得到 USER）成功 | POST /api/v1/auth/register | 通过 | 2 |
| API-认证-03 | 注册：手机号已注册 → 3003（409） | POST /api/v1/auth/register | 通过 | 2 |
| API-认证-04 | 注册：手机号格式不合法 → 3001（400） | POST /api/v1/auth/register | 通过 | 2 |
| API-认证-05 | 注册：密码不合规（仅字母）→ 3001（C-18） | POST /api/v1/auth/register | 通过 | 2 |
| API-认证-06 | 注册：验证码错误 → 1004（400） | POST /api/v1/auth/register | 通过 | 2 |
| API-认证-07 | 登录成功：令牌、expiresIn=7200（C-17）、用户信息 | POST /api/v1/auth/login | 通过 | 5 |
| API-认证-08 | 登录：密码错误 → 1002（401） | POST /api/v1/auth/login | 通过 | 2 |
| API-认证-09 | 登录：手机号未注册 → 1002（401，与密码错误同码，防枚举） | POST /api/v1/auth/login | 通过 | 2 |
| API-认证-10 | 登录：验证码错误 → 1004（400），不计入账号失败次数 | POST /api/v1/auth/login | 通过 | 2 |
| API-认证-11 | 受保护接口无令牌 → 1001（401） | GET /api/v1/users/me | 通过 | 2 |
| API-认证-12 | 令牌签名被篡改 → 1001（401） | GET /api/v1/users/me | 通过 | 2 |
| API-认证-13 | alg=none 无签名令牌 → 1001（401）（HS256 固定） | GET /api/v1/users/me | 通过 | 2 |
| API-认证-14 | 令牌格式非法（非 JWT 三段）→ 1001（401） | GET /api/v1/users/me | 通过 | 2 |
| API-认证-15 | 登出成功，旧令牌随即失效（jti 入黑名单）→ 1001 | POST /api/v1/auth/logout<br>GET /api/v1/users/me | 通过 | 4 |
| API-认证-16 | 登出：无令牌 → 1001（401） | POST /api/v1/auth/logout | 通过 | 2 |
| API-认证-17 | 账号被禁用：旧令牌 → 1005（先于令牌版本判断）；禁用账号登录 → 1005 | PUT /api/v1/users/{id}/status<br>GET /api/v1/users/me<br>POST /api/v1/auth/login | 通过 | 6 |
| API-调拨-01 | 建立袋池：东区建档入库 4 只（L） | POST /api/v1/bags/batch<br>POST /api/v1/bags/stock-in | 通过 | 1 |
| API-调拨-02 | 创建调拨单（东区 → 西区，计划 3）：CREATED，无出库 | POST /api/v1/allocations | 通过 | 7 |
| API-调拨-03 | 创建调拨单：源站与目标站相同 → 3001（400） | POST /api/v1/allocations | 通过 | 2 |
| API-调拨-04 | 创建调拨单：目标站已停用（站点 D）→ 4009（409） | POST /api/v1/allocations | 通过 | 2 |
| API-调拨-05 | 创建调拨单：站点不存在 → 3002（404）；计划数为 0 → 3001（400） | POST /api/v1/allocations | 通过 | 4 |
| API-调拨-06 | 创建调拨单：站管令牌 → 2001（403） | POST /api/v1/allocations | 通过 | 2 |
| API-调拨-07 | 调拨单详情（平台）：CREATED 时明细为空 | GET /api/v1/allocations/{id} | 通过 | 4 |
| API-调拨-08 | 出库（T14）：非源站站管（西区）→ 整单 2002（403），袋不被处理 | POST /api/v1/allocations/{id}/dispatch | 通过 | 3 |
| API-调拨-09 | 出库（T14，分次）：源站出库 E1、E2 → IN_TRANSIT，两只 TRANSFERRING，源站库存 −2 | POST /api/v1/allocations/{id}/dispatch | 通过 | 8 |
| API-调拨-10 | 出库：同一袋重复出库 → 逐袋 4001；合格项仍出库（E3） | POST /api/v1/allocations/{id}/dispatch | 通过 | 5 |
| API-调拨-11 | 出库：已达计划数（3/3）后继续出库 → 4008（409） | POST /api/v1/allocations/{id}/dispatch | 通过 | 4 |
| API-调拨-12 | 出库完成（finish=true）→ dispatch_finished=1；其后再出库 → 4008 | POST /api/v1/allocations/{id}/dispatch | 通过 | 4 |
| API-调拨-13 | 核收（T15）：目标站（西区）核收 E1、E2 → IDLE 归西区，明细 RECEIVED，西区库存 +2 | POST /api/v1/allocations/{id}/receive | 通过 | 8 |
| API-调拨-14 | 核收：源站管理员核收 → 整单 2002（403）；未出库的袋核收 → 逐袋 4001 | POST /api/v1/allocations/{id}/receive | 通过 | 4 |
| API-调拨-15 | 在途遗失（T17）：未满 C-05（72 小时）→ 逐袋 4010 | POST /api/v1/allocations/{id}/lost | 通过 | 4 |
| API-调拨-16 | 在途遗失成功（夹具：袋 3 出库时间回拨 73 小时，满足 C-05）→ 袋 LOST，调拨单 COMPLETED | POST /api/v1/allocations/{id}/lost | 通过 | 5 |
| API-调拨-17 | 在途遗失：站管令牌 → 2001（403） | POST /api/v1/allocations/{id}/lost | 通过 | 2 |
| API-调拨-18 | 取消调拨：已有明细的单 → 4008（409） | POST /api/v1/allocations/{id}/cancel | 通过 | 2 |
| API-调拨-19 | 取消调拨：CREATED 且无明细 → CANCELLED；站管令牌取消 → 2001 | POST /api/v1/allocations/{id}/cancel | 通过 | 7 |
| API-调拨-20 | 调拨列表（平台）：status / stationId 筛选生效；pageSize=101 → 3001 | GET /api/v1/allocations | 通过 | 8 |
| API-调拨-21 | 调拨列表（站管）：仅本站为源或目标；用户 → 2001 | GET /api/v1/allocations | 通过 | 6 |
| API-调拨-22 | 调拨详情：相关站管（源站）可查；无关站管（站点 C）→ 2002（403） | GET /api/v1/allocations/{id} | 通过 | 4 |
| API-调拨-23 | 调拨明细一致性（数据库）：A1 的 shipped/received 计数与明细状态一致（INV-6） | GET /api/v1/allocations/{id} | 通过 | 3 |
| API-调拨-24 | 出库 / 核收：平台令牌 → 2001（403，角色不符） | POST /api/v1/allocations/{id}/dispatch<br>POST /api/v1/allocations/{id}/receive | 通过 | 4 |
| API-限流-01 | 账号锁定：同一手机号连续 5 次密码错误 → 1002；第 6 次（密码正确）→ 1003（401） | POST /api/v1/auth/register<br>POST /api/v1/auth/login | 通过 | 14 |
| API-限流-02 | 验证码限流：等待窗口复位后，同一 IP 第 21 次获取验证码 → 5001（429） | GET /api/v1/auth/captcha | 通过 | 22 |
| API-限流-03 | 登录限流：验证码窗口内，同一 IP 第 11 次登录请求 → 5001（429）；前 10 次为验证码错误 1004 | POST /api/v1/auth/login | 通过 | 12 |
| API-限流-04 | 限流复位：等待 65 秒后，正常获取验证码并登录成功 | POST /api/v1/auth/login<br>GET /api/v1/auth/captcha | 通过 | 1 |
| API-限流-05 | 收尾：再等待 65 秒，使本轮登录/验证码窗口复位（供下一次运行） | — | 通过 | 1 |
