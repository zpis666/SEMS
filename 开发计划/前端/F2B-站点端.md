# F2B 站点端（PG-10~PG-17）

> 先读 `F2-00-页面共同约定.md`；SRS PG-10~PG-17 行与 5.2 站点端用例；SDS 10.6.2、3.x 回收路由（T06~T08）、5.3.4 盘点处理建议；基线 4.3、4.6、C-05、C-07、C-16。
> 负责文件：`views/station/{Workbench,Stock,Recycle,Disinfect,Maintenance,Inventory,Bags,Orders}.vue` 及 `views/station/components/*`。站管只能操作本站（`profile.stationId`），后端已做数据权限，前端不传他站 id。

## PG-10 工作台 `/station/workbench`

- KPI 行 `StatCard`：可用库存（IDLE）、回收消毒中、维修中、调拨在途、待回收数；低于预警时可用库存卡 `hint` 红字"低于预警阈值 x"（数据 `GET /stations/{id}/inventory`）。
- 低库存时顶部 `el-alert` warning。
- "待回收"卡：`GET /recycles/pending` 列表（订单号、袋码、用户掩码手机号、申报时间），每行"去回收"→ `/station/recycle?codes=袋码`（回收页读取 query 预填清单）；右上"全部回收"。
- 快捷入口网格：新袋入库、回收确认、消毒登记、库存盘点（图标卡）。
- 订阅 `STOCK_CHANGED`、`TODO_CHANGED`、`ws:resync`。

## PG-11 出入库 `/station/stock`（四个页签，页签状态同步到 `?tab=`）

1. 新袋入库：`ScanInput` → `POST /bags/stock-in` → `BatchResultTable`（T01，PENDING_IN → IDLE）。
2. 调拨出库：先选"本站为源站且未完成出库"的调拨单（`GET /allocations` 筛选），显示计划数、已出库数；扫码区标题"已出库 x / 计划 y"；勾选"本次提交后完成出库"（`finish=true`）；`POST /allocations/{id}/dispatch`；超计划 4008 提示。
3. 调拨核收：选"本站为目标站且在途"的调拨单 → 扫码 → `POST /allocations/{id}/receive`。
4. 出入库流水：`GET /stock-records` 表格（时间、袋码、事件、方向标签、操作人），方向/事件/时间范围筛选。

## PG-12 回收确认 `/station/recycle`

- `ScanInput`（支持 `?codes=` 预填）→ `POST /recycles` → `BatchResultTable`；页面说明一句"系统按袋当前状态自动判断：归还回收 / 未使用回收 / 遗失找回"（单一回收入口）。逐袋结果显示后端返回的中文 message。

## PG-13 消毒登记 `/station/disinfect`

- 顶部消毒方法单选（C-16，卡片式三选一）→ `ScanInput` 每行默认"合格"，行内切换"不合格"后出现缺陷说明输入（必填校验）→ `POST /disinfections`（字段照 `DisinfectReq`/`DisinfectItem`）→ 结果（批次号 + 逐袋）。
- 下方"消毒记录"表格：`GET /disinfections`（批次号、方法、时间、合格/不合格数、操作人）。

## PG-14 维修报废 `/station/maintenance`

- 三个操作按钮打开对话框：报修（袋码 + 原因，T11）、修复完成（T12）、报废（袋码 + 原因，T13，危险确认）；袋码输入复用 `normalizeBagCode`/`isValidBagCode`；4006 提示"复用次数已达上限，须报废"并提供"直接报废"快捷按钮。字段照 `RepairReq`/`RepairDoneReq`/`ScrapReq`。
- 记录列表：`GET /maintenance-records`（类型、袋码、原因、状态、时间、操作人）筛选类型/状态。

## PG-15 库存盘点 `/station/inventory`

- `ScanInput`（实盘清单）→ 提交确认弹窗"提交后生成盘点记录，不会修改袋状态" → `POST /inventory-checks` → 结果区：账面数、实盘数、差异数三个 `StatCard`，盘亏表、盘盈表（分类原因中文），表头 `el-alert` 处理建议（SDS 5.3.4）。
- 历史：`GET /inventory-checks` 列表，展开行看差异详情。

## PG-16 本站袋台账 `/station/bags`

- 筛选：状态、规格、批次、袋码；表格：袋码、规格、状态、复用次数/上限、批次、更新时间；行点击打开 `el-drawer` 详情：二维码图片（`GET /bags/{bagCode}/qrcode` blob → objectURL，关闭时 revoke）、"下载二维码"、`Timeline`（`GET /bags/{bagCode}/trace`）。

## PG-17 本站订单 `/station/orders`

- `GET /orders`：筛选状态、类型、逾期、时间范围；表格：订单号、类型、状态（含逾期）、袋码、用户（掩码）、取/还站点、取袋时间；行点击抽屉显示 `GET /orders/{orderNo}` 详情与时间线。

## 验收

按 F2-00 第 7 条，用站管账号在 1440×900 走通：入库 → （用户端/脚本取袋并申报）→ 工作台待回收实时出现 → 回收（含 1 只非法状态袋，看到逐袋失败原因）→ 消毒（含 1 只不合格）→ 维修修复 → 报废 → 盘点 → 调拨出库与核收（调拨单用 helpers 以平台账号创建）；截 PG-10~PG-17 两视口截图。
