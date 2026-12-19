# SEMS（共享快递袋系统）

**Shared Express Mailer System（SEMS）** 是面向校园、社区等快递集散场景的共享快递袋循环管理系统。系统以可重复使用的快递袋为载体，把「取袋 → 使用（取件/寄件）→ 归还 → 回收 → 消毒 → 调拨」连接成可查询、可追溯、可审计的业务闭环，配套库存并发控制、状态机流转、实时推送与操作审计。

本项目为本科毕业设计（广州软件学院 · 网络空间安全专业），采用前后端分离的 B/S 架构，包含**用户端、站点端、平台端**三类入口，共 24 个页面、57 个后端接口、11 张数据表。

**当前版本：SEMS v1.1.0（2026-12-20）**

上一版本 v1.0.0；旧版 v0.1.2 保存在 GitHub 分支 [`legacy-v0.1.2`](https://github.com/zpis666/SEMS/tree/legacy-v0.1.2)。

- 发布说明：[文档/v1.1.0-发布说明.md](文档/v1.1.0-发布说明.md)
- 文档总览：[文档/README.md](文档/README.md)
- 测试报告：[文档/测试报告.md](文档/测试报告.md)

---

## v1.1.0 亮点

1. **前端「周转」整体升级**
   - 统一设计令牌（`frontend/src/styles/tokens.css`）：三层地面（纸面 / 浅青侧栏 / 白卡）、深青墨大面积色、主色只用于动作；Element Plus 全套皮肤覆写；`patterns.css` 沉淀跨页界面原语。
   - 引入 GSAP 3.15.1 动效体系：统一入场曲线（`sems-out`，只向上 14px、0.7s、错落 70ms）、两层页面转场（外壳不重建）与路由滚动衔接、Sidebar 选中底板滑动、数字补间、表格变更行闪底、扫码拒绝抖动；每页一个产品化「时刻」（登录品牌循环示意、首页在持进度、扫码成功描圈、看板与工作台分布条、批量结果数字等）。`prefers-reduced-motion` 下直接落到完成态。
   - 公共页重做（深青墨品牌区 + `AuthLoop` 循环示意：DrawSVG 描线 + MotionPath 袋子运动 + 节点依次点亮）；用户端、站点端 8 页、平台端 7 页共 24 页与全部共享组件重构，保留原有功能与 e2e 契约。
2. **无后端视觉与契约验收工具**：`frontend/e2e/visual/`（隔离构建 + 静态服务 + Playwright 拦截 `/api/**`、`/ws`；双视口 1440×900 / 390×844 截图与问题检查；mock API 覆盖 56/57 端点；`contracts/{user,station,platform}.mjs` 保护 ft-01~ft-10 的选择器/文案/交互契约）。
3. **版本与文档整理**：系统与交付文档版本统一为 `1.1.0`；新增根 README、`文档/README.md`、`文档/v1.1.0-发布说明.md`；旧版调研与审阅记录归并到 `文档/_归档/`；核心文档补 `1.1.0` 修订记录；`测试报告.md` 新增第 10 章 v1.1.0 复测。
4. **兼容性**：后端接口（57 端点）、DTO 字段与数据库结构（11 表）保持 v1.0.0 口径不变，无破坏性变更；前端仅新增依赖 `gsap ^3.15.1`。

---

## 界面预览

<table>
  <tr>
    <td width="50%"><img src="文档/截图/login.png" alt="登录页：品牌循环示意"></td>
    <td width="50%"><img src="文档/截图/platform-dashboard.png" alt="平台端：数据看板"></td>
  </tr>
  <tr>
    <td><sub>登录页：深青墨品牌区与「取袋 → 投递 → 回收 → 消毒 → 回到货架」循环示意，右侧白卡表单</sub></td>
    <td><sub>平台端数据看板：5 张 KPI + 订单趋势、各站库存分布、站点周转率、袋状态占比（含袋状态分布条）</sub></td>
  </tr>
  <tr>
    <td><img src="文档/截图/station-workbench.png" alt="站点端：工作台"></td>
    <td><img src="文档/截图/platform-allocations.png" alt="平台端：调拨管理"></td>
  </tr>
  <tr>
    <td><sub>站点端工作台：库存分布条、KPI 与待回收清单</sub></td>
    <td><sub>平台端调拨管理：账簿式列表与在途/已完成状态</sub></td>
  </tr>
</table>

<p>
  <img src="文档/截图/user-home.png" alt="用户端：首页在持卡（390×844）" width="300">
  &nbsp;&nbsp;&nbsp;
  <img src="文档/截图/user-orders.png" alt="用户端：我的订单（390×844）" width="300">
</p>

<p><sub>用户端（手机优先，390×844）：深墨在持卡与进度条；底部标签栏中央凸起扫码按钮；订单分组页签。</sub></p>

---

## 功能概览（24 页）

| 端 | 入口 | 页面（PG 编号） |
| --- | --- | --- |
| 公共 | `/login`、`/register`、`/change-password`、`/403`、`/404` | 登录（PG-01）、注册（PG-02）、修改密码/首次强制改密（PG-03）、无权限/页面不存在（PG-04） |
| 用户端（手机优先） | `/m/*` | 首页·在持卡（PG-05）、扫码取袋（PG-06，`/m/scan` 与 `/m/bag/:bagCode`）、我的订单（PG-07）、订单详情（PG-08）、个人中心（PG-09） |
| 站点端 | `/station/*` | 工作台（PG-10）、出入库（PG-11，入库/调拨出库/核收/流水）、回收确认（PG-12）、消毒登记（PG-13）、维修报废（PG-14）、库存盘点（PG-15）、本站袋台账（PG-16）、本站订单（PG-17） |
| 平台端 | `/platform/*` | 数据看板（PG-18）、用户管理（PG-19）、站点管理（PG-20）、快递袋管理（PG-21）、订单管理（PG-22）、调拨管理（PG-23）、审计日志（PG-24，只读） |

完整业务口径（8 种袋状态、6 种订单状态、T00~T17 转移规则、25 个错误码、C-01~C-29 口径登记册、权限矩阵）见 [文档/设计基线.md](文档/设计基线.md)。

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | Vue 3.5 + Vite 8 + Pinia + Vue Router + Element Plus 2.x + ECharts 6 + GSAP 3.15 + jsQR，纯 JavaScript |
| 后端 | JDK 21 + Spring Boot 3.5 + MyBatis-Plus 3.5 + JJWT 0.13 + springdoc-openapi 2.x + ZXing 3.5；单一状态机入口 `BagStateMachine` |
| 数据与缓存 | MySQL 8.0（11 张表，权威数据）+ Redis 7（Lua 库存闸门、验证码、限流、黑名单、缓存） |
| 实时 | WebSocket `/ws`（JWT AUTH、心跳、业务事件推送） |
| 测试与工具 | Vitest、Playwright、JMeter、JaCoCo、Docker、Nginx 1.24+ |
| 质量门 | 前端 `npm run lint`（eslint + `scripts/check-style.mjs`：颜色只能出现在 `tokens.css`、禁止 `v-html`/`localStorage`）；后端 `mvnw clean verify`（JaCoCo 门禁） |

---

## 目录结构

```text
SEMS/
├── README.md                  # 本文件
├── CLAUDE.md                  # 开发约定、本机环境、命令速查、口径规则
├── backend/                   # Spring Boot 后端（Maven Wrapper；jar 产物 sems-backend-1.1.0.jar）
├── frontend/                  # Vue 3 前端（src/{api,router,stores,constants,utils,components,layouts,views}）
│   └── e2e/                   # Playwright e2e（ft-01~ft-10）与无后端验收工具 visual/
├── deploy/                    # docker-compose（MySQL/Redis）、Nginx 配置示例、SQL（V1~V3）
├── scripts/                   # db-up / db-down / db-reset、dev-env、run-backend、check-env
├── tests/                     # 可复跑测试资产：api/、api/security/、perf/、nginx/、supply-chain/
├── 文档/                      # 交付文档与测试证据（总览见 文档/README.md）
│   ├── README.md              # 文档地图、阅读顺序、维护规则
│   ├── 设计基线.md            # 唯一口径来源
│   ├── 需求规格说明书.md      # SRS
│   ├── 系统设计说明书.md      # SDS
│   ├── 数据库设计说明书.md    # DB 设计
│   ├── 测试报告.md            # 测试结论与复跑命令（含 v1.1.0 复测）
│   ├── v1.1.0-发布说明.md     # 本次发布说明
│   ├── openapi.json           # 接口契约（57 端点）
│   ├── 测试附件/              # 2026-11-02、2026-11-03 测试精选证据
│   └── _归档/                 # 旧版调研、审阅记录、rc.3 原版、拼装中间件（历史参考）
└── 开发计划/                  # 前端/后端/测试任务书与计划；前端/01-视觉规范.md 为「周转」规范
```

---

## 快速开始（Windows + PowerShell 7）

### 0. 环境要求

- JDK 21（本机默认 `E:\tools-env\jdk-21.0.11+10`，以 `JAVA_HOME` 为准）
- Node.js ≥ 24、npm ≥ 11
- Docker Desktop（MySQL 8.0 / Redis 7 容器，端口仅绑定 `127.0.0.1`：MySQL `3316`、Redis `6389`）
- 端口：后端 `8080`、前端 Vite `5173`（若 Burp Suite 占用 8080，需先调整其代理端口）

### 1. 启动中间件

```powershell
.\scripts\db-up.ps1        # 启动 sems-v1-mysql / sems-v1-redis（首次会生成 deploy/docker/.env 并初始化 V1~V3）
```

> 旧版 v0.1.2 的 `sems-mysql` / `sems-redis`（3306 / 6379）与本项目容器并存，不要停用或删除；`db-reset.ps1` 会清空数据，慎用。

### 2. 后端

```powershell
cd backend
$env:JAVA_HOME = 'E:\tools-env\jdk-21.0.11+10'
.\mvnw.cmd -DskipTests "-Dsems.build.dir=target-run" clean package
cd ..

# 方式 A：开发模式（点引用脚本导出环境变量）
. .\scripts\dev-env.ps1
cd backend; .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"

# 方式 B：后台运行已打包 jar（默认取 backend\target-run\sems-backend-1.1.0.jar）
.\scripts\run-backend.ps1            # 停止：.\scripts\run-backend.ps1 -Stop
```

健康检查：`http://127.0.0.1:8080/api/health` 返回 `{"status":"UP"}`。

### 3. 前端

```powershell
cd frontend
npm install          # 新增依赖 gsap ^3.15.1
npm run dev          # http://127.0.0.1:5173，代理 /api 与 /ws 到 8080
```

**演示账号（种子数据，首次登录强制改密）**

| 角色 | 手机号 |
| --- | --- |
| 平台管理员 | `13800000000` |
| 东区站管理员 | `13800000001` |
| 西区站管理员 | `13800000002` |
| 演示用户 | `13900000001` |

初始密码见 `deploy/sql/V2__init_data.sql` 顶部注释（口令不写入 README/代码）；也可在登录页直接注册新用户。验证码每次必填。

---

## 测试与验证

```powershell
# 前端（frontend/ 下）
npm run lint         # eslint + check-style（140 个文件）
npm run test         # Vitest：40 个文件 / 332 用例
npm run build        # Vite 生产构建

# 无后端视觉与契约验收（不依赖 Docker，frontend/ 下；Git Bash 需加 MSYS_NO_PATHCONV=1）
node e2e/visual/contracts/user.mjs        # 7/7：ft-01/02/08/09 与 /m/scan
node e2e/visual/contracts/station.mjs     # 3/3：ft-03/04/05
node e2e/visual/contracts/platform.mjs    # 2/2：ft-06/07
node e2e/visual/shoot.mjs --path /login --no-token --name login   # 截图验收，读图见规范 §11

# 真实后端 e2e（需后端 8080 已启动）
cd frontend; npx playwright test          # 2026-12-20 实测：14 passed / 10 skipped / 0 failed

# 后端（backend/ 下）
.\mvnw.cmd clean verify                   # 单元 + 集成 + JaCoCo 门禁
```

其他测试线与证据索引（接口回归、安全测试、性能、Nginx 上线检查、依赖扫描）见 [文档/测试报告.md](文档/测试报告.md) 与 [tests/README.md](tests/README.md)；无后端视觉验收工具用法见 [开发计划/前端/01-视觉规范.md](开发计划/前端/01-视觉规范.md) §11。

---

## 文档

| 文档 | 说明 |
| --- | --- |
| [文档/README.md](文档/README.md) | **文档总览与导航**（版本、阅读顺序、维护规则） |
| [文档/设计基线.md](文档/设计基线.md) | 唯一口径来源：状态机、表、接口、错误码、页面、口径登记册 C-01~C-29、安全与工程结构 |
| [文档/需求规格说明书.md](文档/需求规格说明书.md) | SRS：角色、业务流程、功能/非功能需求、用例、验收标准、追溯矩阵 |
| [文档/系统设计说明书.md](文档/系统设计说明书.md) | SDS：架构、模块详细设计、接口、安全、前端、部署、测试设计 |
| [文档/数据库设计说明书.md](文档/数据库设计说明书.md) | 11 张表逐字段设计、索引、约束、账号权限、初始化数据、Redis 与容量 |
| [文档/openapi.json](文档/openapi.json) | OpenAPI 3 接口契约（57 端点，`info.version` 1.1.0） |
| [文档/测试报告.md](文档/测试报告.md) | 测试结论、复跑命令与证据索引；含 v1.1.0 前端升级复测（第 10 章） |
| [文档/v1.1.0-发布说明.md](文档/v1.1.0-发布说明.md) | v1.1.0 变更摘要、升级步骤、验证结果与兼容性 |
| [文档/测试附件/](文档/测试附件/) | 2026-11-02 / 2026-11-03 测试精选证据 |
| [文档/_归档/](文档/_归档/) | 旧版调研、审阅记录、rc.3 原版与拼装中间件（历史参考，非现行口径） |

---

## 版本与分支

- `main`：当前新版 SEMS（v1.1.0 起），默认分支。
- [`legacy-v0.1.2`](https://github.com/zpis666/SEMS/tree/legacy-v0.1.2)：GitHub 原 `main` 上的旧版 v0.1.2 代码与文档归档。
- Tag / Release：`v1.1.0`（2026-12-20）。

## 说明与约定

- 颜色只在 `frontend/src/styles/tokens.css` 定义（`--sems-*`）；页面只调 `src/api/*.js`；禁止 `v-html`、`localStorage`（令牌仅存 `sessionStorage`）。
- 业务口径修改流程：先改 `文档/设计基线.md` 并登记第 13 章，再同步 SRS/SDS/数据库设计说明书/测试报告；`openapi.json` 随接口变更由后端契约测试重新生成。
- 口令、密钥、改后的账号密码不写入代码、文档或提交记录；`deploy/docker/.env`、`frontend/e2e/.accounts.local.json`、`tests/.local/` 已 gitignore。
