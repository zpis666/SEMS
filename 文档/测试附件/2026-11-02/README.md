# F3 功能测试与截图验收（2026-11-02）

> 任务书：`开发计划/前端/F3-功能测试与验收.md`；口径：SDS 12.6（FT-01~FT-10）、12.9，基线第 12 章。
> 执行：前端子代理（sems-fe-worker），工作区 `frontend/` 的 `claude/frontend-style-design-confirm-c4acf2` worktree。
> 所有结论均由下方命令实际执行得出；截图与本说明位于本目录。

## 1 环境版本

| 项 | 版本 / 信息 |
| --- | --- |
| 日期 | 2026-11-02（本地时区 Asia/Shanghai） |
| Node | v24.16.0 |
| npm 源 | `frontend/.npmrc`（npmmirror）；`npm audit` 另用官方源，见 §3 |
| Playwright | `@playwright/test` 1.64.1 |
| Chromium | 156.0.8078.4（Playwright 1.64.1 自带 chromium r1248，已安装） |
| 前端依赖 | Vite 8.3.5、Vue 3.5.44、Element Plus 2.14.7、Vitest 5.0.5、Pinia 4.1.0、Vue Router 4.6.4、ECharts 6.1.0 |
| 后端 | `sems-backend` 1.0.0，Spring Boot 3.5.16，JDK 21.0.11（dev profile，127.0.0.1:8080） |
| MySQL | 8.0.46（容器 `sems-v1-mysql`，127.0.0.1:3316） |
| Redis | 7.4.11（容器 `sems-v1-redis`，127.0.0.1:6389） |
| 运行方式 | 后端由子代理启动、用例结束后已停止；Vite 5173 由 Playwright `webServer` 启动并在结束后停止 |

## 2 执行的命令与结果（frontend\ 下）

| 命令 | 结果 | 输出摘要 |
| --- | --- | --- |
| `npm ci` | 通过（exit 0） | 依赖按 `package-lock.json` 安装，末尾 "63 packages are looking for funding" |
| `npm run lint` | 通过（exit 0） | `check-style: 通过（扫描 128 个文件）`（eslint 覆盖 `e2e/`） |
| `npm run test` | 通过（exit 0） | `Test Files 38 passed (38)`，`Tests 319 passed (319)` |
| `npm run build` | 通过（exit 0） | `✓ built in 1.03s`；element-plus 分包 999.34 kB（预期，见 vite.config.js） |
| `npm run e2e` | 通过（exit 0） | `14 passed, 10 skipped (4.0m)`；10 个跳过为"仅另一视口执行"的用例，见 §4 |
| `npm audit --omit=dev --registry=https://registry.npmjs.org/` | 0 个漏洞（exit 0） | `found 0 vulnerabilities`；见 §3 |

## 3 说明与偏差

- **npm audit 源**：`npm audit` 默认走 npmmirror，返回 `[NOT_IMPLEMENTED] /-/npm/v1/security/* not implemented yet`（exit 1）。改用官方源 `registry.npmjs.org` 复跑，结果为 0 个漏洞（生产依赖）。`.npmrc` 未改动。
- **redirect 编码**：任务书写 `/login?redirect=%2Fstation%2Frecycle`。实际 vue-router 对查询值中的 `/` 不编码，地址为 `/login?redirect=/station/recycle`。解码后参数值完全一致，用例按解码后的 `redirect` 参数断言；这属于任务书字面与框架行为的差异，不视为功能缺陷。
- **C-04 / C-05 时限**：确认遗失（取袋满 14 天）与在途遗失（出库满 72 小时）无法在用例中造时间，只断言按钮禁用与提示文案（FT-06）。
- **验证码与限流**：验证码答案经 `docker exec sems-v1-redis redis-cli` 读取，口令经环境变量传递、不落盘不打印。整轮 e2e 中触发过一次登录限流（C-14，`RATE_LIMITED` 后等待 65 秒重试，符合预期）。
- **账号与数据**：用例各自注册新用户、新建袋与订单（不依赖固定数量）；种子账号只登录不改密（FT-08 使用平台接口新建的站管账号）。
- **console error 判定**：`console.error` 与 `pageerror` 计入；仅忽略 `favicon` 相关的 404（`index.html` 未声明图标）。`console.warn` 不计入（见 §6 的非阻塞发现）。

## 4 用例结果（FT-01 ~ FT-10）

| 编号 | 场景 | 视口 | 结果 | 备注 |
| --- | --- | --- | --- | --- |
| FT-01 | 未登录访问 `/m/bag/{袋码}` → 登录 → 回跳 → 取袋 → 结果卡 | 390×844 | 通过 | 结果卡含订单号；刷新后订单在"我的订单"待启用（进行中）分组 |
| FT-02 | 订单详情：启用登记（取件、寄件）→ 申报归还 | 390×844 | 通过 | 寄件收件人手机号显示 `139****1111`，不回显明文；申报后为回收在途 |
| FT-03 | 回收确认批量提交（含 1 只空闲袋）→ 逐袋结果 → 仅保留失败项 | 1440×900 | 通过 | 失败袋显示中文原因；仅保留后清单只剩失败袋 |
| FT-03 | 同上 | 390×844 | 通过 | 手机端卡片同样标红失败行 |
| FT-04 | 消毒登记（含不合格）、维修报废（报修 → 报废）、库存盘点 | 1440×900 | 通过 | 盘点差异含盘盈（配送中袋）；盘点不产生状态转移（后端核对） |
| FT-05 | 站点新袋入库、调拨出库（分两次，末次完成出库）与西区站核收 | 1440×900 | 通过 | 核收后袋归属西区站、状态空闲（后端核对） |
| FT-06 | 平台批量建档 → 下载二维码 ZIP；新建调拨单；确认遗失 | 1440×900 | 通过 | ZIP 文件名以 `.zip` 结尾且大小大于 0；遗失确认只断言禁用与提示（C-04/C-05） |
| FT-07 | 数据看板 4 张图渲染；另一上下文用户取袋后"今日取袋数"自动刷新 | 1440×900 | 通过 | 两个浏览器上下文；刷新在 10 秒内完成，未刷新页面 |
| FT-08 | 初始密码账号登录被强制进入改密页，访问其他路由仍被拦回 | 1440×900 | 通过 | 站管账号由平台接口新建，初始密码由接口一次性返回 |
| FT-09 | USER 访问 `/platform/dashboard` → 403；未登录访问 `/station/recycle` → 登录 → 回跳；`redirect=//evil.com` → 角色首页 | 390×844 | 通过（3 个用例） | 403 页文案"没有访问权限" |
| FT-10 | 24 个页面双视口截图；无横向滚动（`scrollWidth ≤ clientWidth`）；无 console error | 1440×900 与 390×844 | 通过（各 24 页） | 共 48 张截图，见 §5 |

FT-10 各页逐页检查均通过（横向滚动与 console error 均为零）。

## 5 截图清单（共 80 张，本目录）

截图为视口尺寸（`fullPage: false`），文件名含用例编号与视口。

- FT-01（390，4）：`FT-01-390-login-redirect.png`、`FT-01-390-bag-confirm.png`、`FT-01-390-result-card.png`、`FT-01-390-orders-in-progress.png`
- FT-02（390，4）：`FT-02-390-pickup-pending.png`、`FT-02-390-pickup-in-use.png`、`FT-02-390-pickup-returning.png`、`FT-02-390-send-in-use.png`
- FT-03（1440，3；390，3）：`FT-03-1440-recycle-list.png`、`FT-03-1440-recycle-result.png`、`FT-03-1440-retained-failed.png`；`FT-03-390-recycle-list.png`、`FT-03-390-recycle-result.png`、`FT-03-390-retained-failed.png`
- FT-04（1440，4）：`FT-04-1440-disinfect-list.png`、`FT-04-1440-disinfect-result.png`、`FT-04-1440-maintenance-scrapped.png`、`FT-04-1440-inventory-diff.png`
- FT-05（1440，4）：`FT-05-1440-stock-in-result.png`、`FT-05-1440-dispatch-first.png`、`FT-05-1440-dispatch-finished.png`、`FT-05-1440-receive-result.png`
- FT-06（1440，4）：`FT-06-1440-bag-batch-result.png`、`FT-06-1440-allocation-created.png`、`FT-06-1440-in-transit-lost-gated.png`、`FT-06-1440-order-lost-gated.png`
- FT-07（1440，2）：`FT-07-1440-dashboard-charts.png`、`FT-07-1440-dashboard-refreshed.png`
- FT-08（1440，1）：`FT-08-1440-forced-change-password.png`
- FT-09（390，3）：`FT-09-390-forbidden-403.png`、`FT-09-390-login-redirect-station.png`、`FT-09-390-open-redirect-blocked.png`
- FT-10（1440，24；390，24）：`FT-10-{1440|390}-PG-01-login.png` 至 `FT-10-{1440|390}-PG-24-audit-logs.png`，页面清单与 PG 编号同基线第 8 章（PG-04 为 `/403`）

## 6 非阻塞发现（未改页面，交主会话分派）

1. **`el-pagination` 使用已弃用的 `small` 属性**（开发模式 `console.warn`，Element Plus 提示改用 `size`）。位置：
   - `src/views/station/Bags.vue:188`
   - `src/views/station/Orders.vue:255`
   - `src/views/station/Maintenance.vue:221`
   - `src/views/station/components/StockRecordTable.vue:181`
   - `src/views/station/components/DisinfectRecords.vue:161`
   - `src/views/station/components/InventoryHistory.vue:145`
   - `src/views/platform/components/PagerBar.vue:32`
   
   均为 `:small="isMobile"`；`src/views/user/Orders.vue` 已是 `size="small"`。不影响功能与截图，不计入 FT-10 的 console error，建议统一改为 `:size="isMobile ? 'small' : 'default'"`。
2. 未发现功能性页面缺陷：FT-01~FT-10 的断言全部通过，24 页双视口无横向滚动、无 console error。

## 7 未覆盖项

- 确认遗失（C-04 满 14 天）与在途遗失（C-05 满 72 小时）的"可确认"分支未覆盖（时限无法造数），仅覆盖禁用与提示。
- Edge 冒烟（任务书 F3 第 1 节，可选）未执行。
- 安全测试（ST）与接口测试（API）不在本任务范围。
