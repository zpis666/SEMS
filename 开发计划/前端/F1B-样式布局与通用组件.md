# F1B 样式、布局、通用组件与公共页

> 先读：`00-总计划.md` 第 2、3 节；**`01-视觉规范.md` 全文（本任务的主要依据）**；SRS 第 6 章 UI-01~UI-08 与 PG-01~PG-04 行；SDS 10.6~10.8；F1A 已建好的 `src/`（不要改 `api/`、`stores/`、`router/` 的既有行为，确需改动在报告中说明原因）。

## 1 styles/

- `tokens.css`：按视觉规范第 1 节定义全部 `--sems-*` 令牌与 Element Plus 变量覆盖、chart 令牌；全局 `html, body` 字体、底色、字号、`-webkit-font-smoothing`；工具类 `.sems-code`（等宽）、`.sems-num`（tabular-nums）、`.sems-card`、`.sems-page`（页面容器）、`.sems-page-header`、`.sems-muted`。
- `element-override.css`：表格行高 48px、表头底色 `--sems-bg-page`、卡片阴影、`el-drawer`/`el-dialog` 圆角、手机档 `el-dialog` 宽 92%（`@media (max-width: 767px)`）等；只引用变量。
- 在 `main.js` 中 import 顺序：`element-plus/dist/index.css` → `tokens.css` → `element-override.css`。
- `scripts/check-style.mjs`：实现视觉规范第 8 节的检查（Node 原生 fs 递归，无依赖），输出 `文件:行: 原因`。

## 2 composables/

- `useBreakpoint()`：基于 `matchMedia`，返回响应式 `bp`（`'mobile' | 'tablet' | 'desktop'`，断点 768 / 1200）与 `isMobile`；单例监听，组件卸载不泄漏。
- `usePagedList(fetcher, { defaultQuery, pageSize })`：管理 `query`、`pageNum/pageSize`、`records/total`、`loading/error`、`reload()`、`search()`（回到第 1 页）、`reset()`；pageSize 上限 C-09。F2 全部列表页用它，保证分页/筛选/三态行为一致。
- `useScanner()`（CameraScanner 内部用）：基于 `utils/scanner.js`，管理 video 流、逐帧解码（`requestAnimationFrame`，解码成功后暂停 1 秒防重复）、`stop()` 释放所有 track。

## 3 components/（SDS 10.8 + 补充）

| 组件 | 要点 |
| --- | --- |
| `BagStatusTag` / `OrderStatusTag` | props `status`；只读 `constants/status.js`；未知状态显示原编码 + info 色；`OrderStatusTag` 支持 `overdue` 布尔，追加"逾期"小标签 |
| `CodeText` | 等宽显示袋码/订单号；可选 `copyable`（点击复制，`ElMessage.success('已复制')`）；过长省略 + `title` |
| `StatCard` | props `label`、`value`、`icon`、`hint`、`hintType`（如 danger 用于"低于预警"）、`loading`；视觉规范第 3 节 KPI 样式 |
| `PageState` | props `loading`、`error`、`empty`、`emptyText`、`emptyAction`；插槽 `default`；错误时显示原因 + "重试"按钮（emit `retry`），UI-08 |
| `ResultCard` | props `type`（success/error/warning）、`title`、`description`；插槽 `actions` |
| `Timeline` | props `items`（字段照后端 `TimelineVO` / `BagTraceVO`），显示时间、事件中文名、前后状态标签、操作人、站点、备注；事件中文名取 `BagEvent` 编码对应（在 `constants/enums.js` 增加 `BAG_EVENT`，核对后端 `BagEvent.java`） |
| `ResponsiveTable` | props `data`、`columns`（`[{prop,label,width,minWidth,slot,mobileHidden,primary}]`）、`loading`；桌面/平板 `el-table`（列插槽透传），手机档渲染卡片列表（`primary` 列作卡片标题，其余 `label: value` 两列排布，操作插槽放卡片底部）；保证 390px 下无横向滚动 |
| `ScanInput` | 连续扫码清单（UI-07、SDS 10.6.2）：输入框自动聚焦，扫码枪"输入 + 回车"与手输；每条先 `normalizeBagCode` + `isValidBagCode`，校验失败/重复/超过 `max`（默认 C-07）即时提示且不加入；清单显示序号、袋码、可逐条删除、"清空"；可选"摄像头"按钮打开 `CameraScanner`；`v-model` 为袋码数组；`slot` 支持每行额外内容（消毒页的合格/不合格切换）；暴露 `focus()`、`setCodes(arr)`（"仅保留失败项"用） |
| `CameraScanner` | 对话框/内嵌两种模式；视频取景框 + 扫描线动画；`useScanner` 降级链；权限拒绝/无设备/非 HTTPS 时显示原因并提供"手动输入袋码"输入框（NFR-USE-03）；emit `detected(code)` |
| `BatchResultTable` | props `result`（`{total,success,failed,items:[{bagCode,success,code,message}]}`）；顶部三数字；失败行浅红底 + `errorText(code,message)`；按钮"仅保留失败项"（emit `retain-failed(codes)`）；手机档转卡片 |
| `ChartPanel` | props `option`、`height`、`loading`；ECharts 按需引入（`echarts/core` + Line/Bar/Pie + Grid/Tooltip/Legend/Title + CanvasRenderer）；`ResizeObserver` 自适应、卸载 `dispose`；导出 `chartColors()` 从 CSS 变量读系列色 |
| `StationSelect` | `v-model` 站点 id；调 `listStations`；只列启用站点；`showStock` 时选项右侧显示可用库存，库存 0 时灰显 |
| `PageHeader` | 标题 + 副标题 + 右侧操作插槽（管理端页面统一用） |

## 4 layouts/（视觉规范第 3、4 节）

- `StationLayout` / `PlatformLayout`：共用一个 `AdminShell`（`components/AdminShell.vue`，props `menus`、`subtitle`）；菜单从路由 `meta`（title、icon）生成，当前路由高亮；顶栏：页面标题（`meta.title`）、站点端显示本站名称（`profile.stationId` → `listStations` 取名）、WebSocket 状态点（open 绿 / connecting 黄 / closed 灰，带文字 tooltip）、用户下拉（昵称、角色、修改密码 → `/change-password`、退出登录二次确认）；平板折叠、手机抽屉。
- `UserLayout`：顶部标题栏（`meta.title`，非一级页显示返回）+ 内容 + 底部标签栏（首页 `/m/home`、扫码 `/m/scan` 居中凸起、订单 `/m/orders`、我的 `/m/profile`）；`/m/bag/:bagCode` 高亮"扫码"；桌面宽度内容居中 480px。
- 三个布局在登录后（已有 token）挂载时调用 `ws.connect()`（幂等）。

## 5 公共页（PG-01~PG-04）

- **登录**：桌面左右分栏——左侧主色品牌区（Logo、"SEMS 共享快递袋"、一句标语"一只袋子，循环每一次投递"、3 条特性小字），右侧白卡表单；手机只有表单卡（顶部 Logo）。字段：手机号（11 位）、密码（显示/隐藏）、验证码（输入框 + 右侧验证码图片，点击刷新；登录失败自动刷新并清空验证码）。提交后按 `safeRedirect(route.query.redirect, homePath)` 跳转；`mustChangePassword` 由守卫处理。底部"没有账号？去注册"。
- **注册**：手机号、昵称、密码、确认密码、验证码；密码规则 C-18 前端同步校验并给出规则提示；成功后提示并跳登录（手机号回填）。
- **修改密码**：原密码、新密码、确认；初始密码强制进入时顶部 `el-alert` 说明原因，且不显示"返回"；成功后按后端行为处理（若旧令牌失效：提示"密码已修改，请重新登录"，清登录态跳登录；以后端 `PUT /users/me/password` 实际响应为准，在报告中说明）。
- **403/404**：`ResultCard` 风格大图标 + 文案（"没有访问权限" / "页面不存在"）+ "返回首页"（按角色 `homePath`，未登录去 `/login`）。

## 6 验收（必须真实跑）

1. `npm run lint`（含 check-style，故意在任意 .vue 写一个 `#fff` 验证会失败后删掉，报告中贴失败输出）、`npm run test`、`npm run build` 通过。
2. 为 `ResponsiveTable`、`ScanInput`（校验失败/重复/上限/删除）、`BatchResultTable`（仅保留失败项）、`StatusTag`、`useBreakpoint` 写 Vitest 组件测试。
3. 按 `00-总计划.md` 第 3 节启动后端与 Vite，用 Playwright 脚本（`e2e/` 下临时脚本即可，F3 会整理）或浏览器：用平台、站管、演示用户三个初始账号走一遍"登录 → 强制改密 → 重新登录 → 进入各端布局"，截取 1440×900 与 390×844 的登录页、三个布局空页面截图放到 `frontend/e2e/screenshots/f1b/`（该目录 gitignore），报告列出文件名。改后的密码按总计划第 3 节保存。
