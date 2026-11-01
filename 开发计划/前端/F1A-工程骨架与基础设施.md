# F1A 工程骨架与基础设施

> 先读：`开发计划/前端/00-总计划.md`（第 2 节共同约定）、`01-视觉规范.md`；基线第 4.1、4.2、6、7、8、9 章；SDS 2.7、7.1.5、7.3.5、10.1~10.5、12.2（UT-FE 行）；后端 `backend/src/main/java/com/sems/module/*/controller` 与 `dto`、`common/ErrorCode.java`、`statemachine/BagStatus.java`、`security/Role.java`。
> 本任务不写页面与样式（F1B 负责），只建骨架与无 UI 的基础层。

## 1 工程

- 在仓库根目录建 `frontend/`（包名 `sems-frontend`，`"type": "module"`，`"private": true`，`engines.node >= 24`）。
- `frontend/.npmrc`：`registry=https://registry.npmmirror.com/`。
- 依赖（安装当前稳定版并锁定，装完 `npm ls --depth=0` 贴入报告）：
  - 运行：`vue@^3.5`、`vue-router@^4`、`pinia`、`element-plus@^2`、`@element-plus/icons-vue`、`axios@^1`、`echarts@^6`、`jsqr`。
  - 开发：`vite@^8`、`@vitejs/plugin-vue`（与 Vite 8 兼容的版本）、`vitest`（与 Vite 8 兼容）、`@vue/test-utils`、`jsdom`、`eslint@^9`、`eslint-plugin-vue`、`globals`、`@playwright/test`（只装包，不装浏览器，F3 再装）。
- `package.json` scripts：`dev`、`build`、`preview`、`test`（`vitest run`）、`test:watch`、`lint`（`eslint . && node scripts/check-style.mjs`；F1B 前 `check-style.mjs` 先放一个只 `process.exit(0)` 的占位，F1B 实现）、`e2e`（`playwright test`）。
- `vite.config.js`：`@` → `src`；`server.port 5173`、`strictPort`；代理 `/api` → `http://127.0.0.1:8080`，`/ws` → `ws://127.0.0.1:8080`（`ws: true`）；`build.rollupOptions.output.manualChunks` 把 `element-plus`、`echarts` 分出单独 chunk；Vitest 配置写在同文件 `test` 节（`environment: 'jsdom'`，`include: ['src/**/*.test.js']`）。
- `eslint.config.js`（flat config）：`eslint-plugin-vue` 的 `flat/recommended` + `no-unused-vars`、`vue/no-v-html: error`、`vue/multi-word-component-names: off`；忽略 `dist`、`node_modules`、`playwright-report`、`test-results`。
- `index.html`：`lang="zh-CN"`，`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`，标题"SEMS 共享快递袋"。
- `src/main.js`：创建 app，`use(createPinia())`、`use(router)`、`use(ElementPlus, { locale: zhCn })`；**import `element-plus/dist/index.css`**，并预留 `import './styles/tokens.css'` 与 `./styles/element-override.css`（F1A 先建两个空文件，各一行注释）。
- 目录按 SDS 2.7 建全：`src/{api,router,stores,constants,utils,composables,components,layouts,views/{common,user,station,platform},styles}`、`e2e/`、`scripts/`。

## 2 constants/

- `status.js`：`BAG_STATUS`（8 键）、`ORDER_STATUS`（6 键），每项 `{ label, type, icon }`，取值严格照 `01-视觉规范.md` 第 5 节；`icon` 存 `@element-plus/icons-vue` 组件引用。另导出 `bagStatusOptions`、`orderStatusOptions`（筛选下拉用，`[{value,label}]`）。
- `enums.js`：`ROLE`（USER/STATION_ADMIN/PLATFORM_ADMIN 及中文名）、`ORDER_TYPE`（PICKUP 取件用袋 / SEND 寄件用袋）、`BAG_SPEC`（S/M/L）、`EXPRESS_COMPANY`（C-15，8 项）、`DISINFECT_METHOD`（C-16，3 项）、`DISINFECT_RESULT`、用户状态、站点状态、调拨单状态与明细状态、维修记录类型/状态、审计结果、出入库方向——**每个都打开后端对应枚举或实体/DTO 核对编码**，后端没有的不要发明，在报告中列出你核对的文件。
- `errors.js`：基线第 7 章 25 个码 → 中文文案（用"含义"列改写为面向用户的一句话，如 4004 → "在持袋数已达上限，请先归还后再取袋"）；导出 `errorText(code, message)`：有后端中文 `message` 优先用它（判定"含中文字符"），否则查表，查不到给"操作失败，请稍后重试"；网络错误（code 为 -1 或无响应）给"网络异常，请检查网络后重试"。
- `limits.js`：前端用到的 C-xx（C-01、C-04、C-07、C-08、C-09、C-18 密码规则、C-19、C-24、C-25、C-29 表单约束），每项注释编号。

## 3 utils/

- `request.js`：按 SDS 10.4 实现，并修正一处：**HTTP 401 只在 `code` 为 1001（或无 code）时清登录态并跳 `/login?redirect=`；1005 清登录态、提示"账号已禁用"并跳登录；1002/1003/1004 只提示不跳转**（否则登录页无法显示"密码错误"）。1006 → `/change-password`；429 或 5001 → "操作过于频繁，请稍后再试"；`config.silent` 关闭统一提示；blob 响应原样返回、blob 错误体解析成 JSON；成功时返回 `res.data.data`；`ApiError(code, message, data)` 导出。router 与 user store 用惰性 import 或注入，避免循环依赖。
- `bagCode.js`：`isValidBagCode(code)`（正则 + 模 31 校验位，基线 10.1）、`normalizeBagCode(input)`（去空白、转大写；从二维码 URL `…/m/bag/{bagCode}` 中提取袋码）。
- `format.js`：`formatDateTime`、`formatDate`、`fromNow`（"3 天前"）、`daysSince`、`formatPercent`。
- `scanner.js`：无 UI 的解码降级链（NFR-USE-03）：`hasBarcodeDetector()`、`createDecoder()` → 返回 `{ kind: 'native'|'jsqr', decode(source) }`，优先 `BarcodeDetector({formats:['qr_code']})`，不支持或构造失败降级 jsQR（从 canvas `getImageData` 解码）；`openCamera()` 封装 `getUserMedia({video:{facingMode:'environment'}})`，把"权限拒绝/无设备/非安全上下文"映射为可读原因（`NotAllowedError`、`NotFoundError`、`!isSecureContext`）。摄像头 UI 在 F1B `CameraScanner`。
- `requestId.js`：`newClientRequestId()` → `crypto.randomUUID()`（不可用时降级为 `crypto.getRandomValues` 拼 UUID v4）。
- `download.js`：`saveBlob(blob, filename)`（`URL.createObjectURL` + 临时 `<a>`，用后 revoke）；从 `Content-Disposition` 解析文件名。

## 4 api/（57 端点，函数 ↔ 端点一一对应）

- 按模块分文件：`auth.js`、`user.js`、`station.js`、`bag.js`、`maintenance.js`、`order.js`、`recycle.js`、`disinfect.js`、`inventory.js`、`allocation.js`、`stockRecord.js`、`stats.js`、`audit.js`、`health.js`（`/api/health` 不在 `/api/v1` 下，单独 baseURL）。
- 函数名动词开头（`getCaptcha`、`login`、`listBags`、`createBagBatch`、`downloadQrcodeZip`…），每个函数上方一行 JSDoc：`/** GET /bags/{bagCode}/trace 流转追溯 */`。请求体/查询参数字段名**逐字照后端 DTO**（如 `BorrowReq`、`StartReq`、`DispatchReq`、`OrderQuery`），在 JSDoc 中列出字段。
- 二维码 PNG 与 ZIP 用 `responseType: 'blob'`；批量接口一律支持透传 `config`（页面传 `{ silent: true }`）。
- 后端 Controller 实际路径/方法与基线第 6 章不一致的，以后端为准并在报告中列出差异。

## 5 stores/ 与 composables/

- `stores/user.js`（SDS 10.3、7.1.5）：`token`（镜像到 `sessionStorage`，键 `sems.token`）、`profile`；getters `role`、`homePath`（USER → `/m/home`，STATION_ADMIN → `/station/workbench`，PLATFORM_ADMIN → `/platform/dashboard`）；actions `login(form)`（按后端 `LoginVO` 取 token 与用户信息）、`fetchMe`、`logout`（调接口，失败也清本地）、`clear`。登录成功后调 `ws.connect()`，`clear` 时 `ws.disconnect()`。
- `stores/ws.js`（基线 6.1、SDS 7.3.5）：`status`（idle/connecting/open/closed）、`retry`；`connect()` → `new WebSocket(`${proto}//${location.host}/ws`)`，`onopen` 发首帧 `{type:'AUTH',token}`；每 C-19 秒发 `{type:'PING'}`；断线按 C-24 指数退避重连（1s 起倍增、上限 30s，登出后不重连）；关闭码 4401 不重连，`user.clear()` 并跳登录；重连成功与 `visibilitychange` 回到前台时广播本地事件 `ws:resync`；收到消息按 `type` 分发。内部事件总线自己实现（不引入 mitt）。
- `composables/useWsEvent.js`：`useWsEvent(type, handler)` 在 `onMounted` 订阅、`onUnmounted` 解绑；`useWsEvent('ws:resync', reload)` 同样适用。另导出 `throttle(fn, ms)` 供看板节流（≥ 3 秒）。

## 6 router/

- `router/index.js`：history 模式；24 个页面路由全部注册（基线第 8 章），组件懒加载，**页面文件现在就建好占位**（`<template><div>页面名 PG-xx（待实现）</div></template>`），文件名固定如下，F1B/F2 只填内容不改路由：
  - `views/common/`：`Login.vue`、`Register.vue`、`ChangePassword.vue`、`ErrorPage.vue`（`/403` 与 `/:pathMatch(.*)*` 共用，`props` 传 `code: 403|404`）
  - `views/user/`：`Home.vue`、`ScanBorrow.vue`（`/m/scan` 与 `/m/bag/:bagCode` 共用）、`Orders.vue`、`OrderDetail.vue`、`Profile.vue`
  - `views/station/`：`Workbench.vue`、`Stock.vue`、`Recycle.vue`、`Disinfect.vue`、`Maintenance.vue`、`Inventory.vue`、`Bags.vue`、`Orders.vue`
  - `views/platform/`：`Dashboard.vue`、`Users.vue`、`Stations.vue`、`Bags.vue`、`Orders.vue`、`Allocations.vue`、`AuditLogs.vue`
  - 三个布局占位 `layouts/UserLayout.vue`、`StationLayout.vue`、`PlatformLayout.vue`（暂时只有 `<router-view />`），对应 `/m`、`/station`、`/platform` 父路由，`meta.roles` 分别为 USER、STATION_ADMIN、PLATFORM_ADMIN；每条子路由 `meta.title`（中文）与 `meta.pg`（如 `'PG-12'`）；管理端子路由加 `meta.icon`（图标组件名，供 F1B 侧栏菜单生成）。
- 守卫按 SDS 10.2；`/` 按角色重定向；登录页已登录时直接去 `homePath`；`afterEach` 设 `document.title = meta.title + ' - SEMS'`。
- `router/redirect.js`：`safeRedirect(raw, fallback)` 只接受以 `/` 开头且不以 `//` 或 `/\` 开头的路径（防开放重定向），否则返回 fallback。

## 7 单元测试（`src/**/*.test.js`，UT-FE）

- `utils/bagCode.test.js`：基线 10.1 的 4 个向量为真；格式错误、校验位错误、小写（normalize 后为真）、校验位为 I/O/S/Y/Z 为假；从二维码 URL 提取。
- `constants/status.test.js`：`BAG_STATUS` 键集合 === 8 个基线编码，`ORDER_STATUS` === 6 个；每项有 label/type/icon。
- `constants/errors.test.js`：25 个码齐全且与基线一致（含 0）；`errorText` 三种分支。
- `utils/request.test.js`：用 axios 自定义 adapter 模拟：成功解包；401+1001 清登录态并跳转（带 redirect）；401+1002 不跳转；1005；1006 跳改密；429；`silent` 不提示；网络错误文案；blob 错误体解析。
- `router/redirect.test.js`：`/m/orders` 通过；`//evil.com`、`https://evil.com`、`/\evil.com`、空值回退。
- `stores/ws.test.js`：用假 WebSocket + fake timers：首帧为 AUTH；重连间隔 1、2、4…30 封顶；4401 不重连；logout 后不重连；重连成功广播 `ws:resync`。
- `api/contract.test.js`：一张 57 行的表 `[函数名, 方法, 路径模板]`（照后端 Controller），逐个调用并用 adapter 捕获请求，断言方法与 URL；断言表中函数数 = 57 且各 api 文件导出的函数总数也 = 57。

## 8 完成标准

`npm ci`（用生成的 lock 重装一次）、`npm run lint`、`npm run test`、`npm run build` 全部通过；`npm run dev` 能启动并在浏览器打开 `/login` 看到占位页（无需后端）。报告附命令输出末尾、`npm ls --depth=0`、DTO/路径与基线的差异清单。
