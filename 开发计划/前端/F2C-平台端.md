# F2C 平台端（PG-18~PG-24）

> 先读 `F2-00-页面共同约定.md`；SRS PG-18~PG-24 行与 5.3 平台端用例；SDS 10.6.3；基线 6 章周转率定义、C-04、C-05、C-08、C-25。
> 负责文件：`views/platform/{Dashboard,Users,Stations,Bags,Orders,Allocations,AuditLogs}.vue` 及 `views/platform/components/*`。平台管理员**不执行站点实物操作**（职责分离），页面不出现入库/回收等按钮。

## PG-18 数据看板 `/platform/dashboard`

- KPI 5 张 `StatCard`（`GET /stats/overview`）：袋总数、今日取袋数、进行中订单、逾期订单（>0 时 danger hint）、近 30 天周转率（百分比/小数按后端字段含义显示，tooltip 说明定义）。
- 4 张 `ChartPanel`（桌面 2×2 网格，手机单列）：订单趋势折线（取件/寄件/完成三条，`/stats/order-trend?days=`）、库存分布堆叠柱（按站点、按状态，`/stats/stock-distribution`，状态颜色对应视觉规范第 5 节）、站点周转率柱（`/stats/turnover?days=`）、袋状态占比环形饼（来自 overview 的状态分布）。
- 趋势与周转率卡右上 7/30/90 天切换（默认 30，C-25）。
- 订阅 `DASHBOARD_CHANGED`、`STOCK_CHANGED`：用 `throttle` ≥ 3 秒重拉；`ws:resync` 重拉。

## PG-19 用户管理 `/platform/users`

- 筛选：角色、状态、手机号；表格：手机号（掩码）、昵称、角色标签、绑定站点、状态开关、创建时间、操作（编辑、重置密码）。
- 新建：只能建 STATION_ADMIN / PLATFORM_ADMIN；角色为站管时站点必填（`StationSelect`）。编辑：昵称、角色、站点（提示"修改角色或站点会使其当前登录失效"）。
- 启停：`el-switch` + 确认；禁用自己时后端 3001，前端也对当前用户行禁用开关。
- 创建或重置密码成功后：对话框**一次性**展示初始密码（等宽大字 + 复制按钮 + "关闭后无法再次查看"），关闭即从内存清除（SDS 10.6.3）。

## PG-20 站点管理 `/platform/stations`

- 表格：站点编码、名称、地址、营业时间、可用库存、预警阈值、预警标记（低于时红色标签）、状态开关、操作（编辑、库存详情）。
- 新建/编辑对话框（字段照 `StationSaveReq`）；停用：确认 → 4011 时提示"站点存在未结袋，不能停用"。
- 库存详情抽屉：`GET /stations/{id}/inventory` 各状态数量（状态标签 + 数字条形）。顶部"低库存预警"卡：`GET /stations/warnings`。

## PG-21 快递袋管理 `/platform/bags`

- 主操作"批量建档"对话框：站点、规格、数量（1~C-08）→ `POST /bags/batch` → 结果对话框：批次号、袋码列表（`CodeText`，可滚动）、"下载二维码 ZIP"（`GET /bags/qrcodes?batchNo=`，`saveBlob`）。
- 台账：筛选站点、状态、规格、批次、袋码；行点击抽屉（同 PG-16：二维码、下载、追溯时间线）；表格上方"按批次下载二维码"输入批次号。

## PG-22 订单管理 `/platform/orders`

- 筛选：状态、类型、逾期、站点、时间范围；表格同 PG-17 + 操作列。
- "确认遗失"按钮只对在持订单显示，按 C-04 用取袋时间前端计算：未满时禁用并 tooltip"x 天后可确认"；满足后确认弹窗（危险）→ `POST /orders/{orderNo}/lost`；4010 仍按后端提示。
- 行点击抽屉看详情与时间线。

## PG-23 调拨管理 `/platform/allocations`

- 新建调拨单：源站、目标站（不可相同）、计划数量；任一站停用 4009。
- 表格：单号、源站 → 目标站、计划/已出库/已核收/在途遗失、状态标签、创建时间、操作（详情、取消（仅 CREATED 且无明细）、确认在途遗失）。
- 详情抽屉：`GET /allocations/{id}`：基本信息 + 进度条 + 明细表（袋码、明细状态、出库/核收时间）。
- 确认在途遗失：从明细中勾选在途袋码（或粘贴清单）→ 按 C-05 判断出库时间，未满 72 小时提示并禁用 → `POST /allocations/{id}/lost` → `BatchResultTable`。

## PG-24 审计日志 `/platform/audit-logs`

- 筛选：模块、动作、结果（SUCCESS/FAIL/DENIED）、操作人、时间范围；表格：时间、操作人、角色、模块、动作、结果标签（DENIED 用 danger）、IP、错误码；行展开显示入参（后端已脱敏，用 `<pre>` 文本显示 JSON，**不得用 v-html**）。

## 验收

按 F2-00 第 7 条，用平台账号在 1440×900 走通：建站 → 建站管 → 一次性密码对话框 → 批量建档 → 下载 ZIP（确认文件落盘且非空）→ 建调拨单 → 看板 4 图渲染 → 审计日志可查到上述操作；截 PG-18~PG-24 两视口截图。
