# F2A 用户端（PG-05~PG-09，手机优先）

> 先读 `F2-00-页面共同约定.md`；SRS PG-05~PG-09 行与 5.1 用户端用例；SDS 10.6.1、图 10-2、10.4 幂等段；基线 2.2、4.2、4.4、C-01、C-29。
> 负责文件：`views/user/{Home,ScanBorrow,Orders,OrderDetail,Profile}.vue` 及 `views/user/components/*`。

## PG-05 首页 `/m/home`

- 顶部主色"在持卡"：在持数 / C-01（大号数字 + 细进度条），在持已满时副文字"已达上限，请先归还"；数据来自 `GET /orders/mine` 返回的在持袋数字段（照 `MyOrderPageVO`）。
- "进行中订单"区：最多 3 条在持订单的小卡（订单号、类型、状态标签、取袋时间），点击进详情；有待启用订单时卡片显示"去启用登记"提示；无则不显示该区。
- "附近站点"区：`GET /stations` 站点卡（名称、地址、营业时间、可用库存大数字；库存 0 灰显并标"暂无可用"）。
- 订阅 `STOCK_CHANGED` → 重拉站点；`ORDER_CHANGED` → 重拉订单；`ws:resync` → 全部重拉。

## PG-06 扫码取袋 `/m/scan`、`/m/bag/:bagCode`

- 页面阶段**只用一个枚举** `phase ∈ scan | confirm | submitting | result | error`（SDS 图 10-2），不得用散落的布尔变量。
- `scan`：内嵌 `CameraScanner`（取景框占屏宽）+ 下方"手动输入袋码"（`normalizeBagCode` + `isValidBagCode`，错误即时提示）。从 `/m/bag/:bagCode` 进入时跳过 scan 直接查袋。
- 查袋 `GET /bags/{bagCode}`：成功 → `confirm`；3001/3002 → `error`（显示原因 + "重新扫码"）。
- `confirm`：袋信息卡（袋码、规格、所属站点、状态标签）；`borrowable=false` 时确认按钮禁用并显示原因（字段照 `BagDetailVO`）；用途二选一大卡片（取件用袋 / 寄件用袋，各一句说明，见基线 2.2）；底部通栏"确认取袋"。
- 点击确认时**生成一次** `clientRequestId` 存页面状态 → `submitting` → `POST /orders`（`silent: true`）：成功 → `result`（`ResultCard` 成功：订单号、"请在使用前完成启用登记"、按钮"去启用登记"→ 订单详情、"返回首页"）；4002/4003/4004/4009 等业务码 → `error`（`errorText`）；网络超时/无响应 → 回 `confirm` 并提示"网络超时，可重试"，**重试复用同一 clientRequestId**；只有成功或用户"重新扫码"才清空。
- Vitest（UT-FE 扫码页四种情况）：`views/user/ScanBorrow.test.js` mock `api/bag`、`api/order`：成功 → result；业务失败 → error；畸形应答（`data` 缺订单号）→ error 且不崩溃；超时后重试两次调用的 `clientRequestId` 相同。

## PG-07 我的订单 `/m/orders`

- 顶部分段页签：进行中（PENDING_USE/IN_USE/RETURNING）、已完成、已取消/遗失（按后端 `OrderQuery`/`/orders/mine` 支持的参数实现分组，不支持多状态时前端分组并在报告说明）。
- 订单卡：订单号、类型、状态标签（含逾期）、袋码、取袋站点、时间；下拉加载更多或分页。空态带"去扫码取袋"按钮。订阅 `ORDER_CHANGED`。

## PG-08 订单详情 `/m/orders/:orderNo`

- 上：订单信息卡（订单号、类型、状态、袋码、取/还站点、各时间点；SEND 显示快递公司、运单号、收件人姓名、**收件人手机号只显示后端返回的掩码**）。中：`Timeline`。下：操作区按状态（SDS 10.6.1）：
  - PENDING_USE：启用登记表单（`StartReq`）——PICKUP：取件码（选填，C-29 字母数字逗号 ≤100）、件数（1~10，`inputmode="numeric"`）；SEND：快递公司（C-15 下拉）、运单号（8~30 字母数字）、收件人姓名（1~20）、收件人手机号（11 位，`inputmode="numeric"`）；4007 显示"运单号重复"在字段下。另有"撤回"文字按钮，确认弹窗提示"请将袋子放回原站点货架"。
  - IN_USE：申报归还——`StationSelect` 选归还站点 → 确认。
  - RETURNING：提示卡"已申报归还到 xx 站，等待站点确认回收"。
  - 终态：无操作。
- 订阅 `ORDER_CHANGED`（data 中订单号匹配时重拉）。非本人订单 2002 → 显示 403 文案。

## PG-09 个人中心 `/m/profile`

- 资料卡（头像首字圆形、昵称、手机号掩码、角色）；修改昵称（行内编辑或对话框，`PUT /users/me`）；"修改密码"→ `/change-password`；"退出登录"二次确认 → `user.logout()` → `/login`。底部显示版本 `SEMS v1.0.0`。

## 验收

按 F2-00 第 7 条，用演示用户在 390×844 走通：首页 → 手输袋码取袋（取件、寄件各一次）→ 启用登记 → 申报归还 → 撤回（另取一只）；截 PG-05~PG-09 两视口截图（扫码页截 scan、confirm、result 三个阶段）。站点端未完成时，袋的建档入库用 helpers 脚本调接口准备。
