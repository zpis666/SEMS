# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目现状

SEMS（共享快递袋系统，Shared Express Mailer System）v1.0.0，本科毕业设计（网络空间安全方向）。**后端已实现**：`backend/` 含全部 57 个端点与 T00~T17 共 20 条规则，`clean verify`（含 JaCoCo 门禁）通过——2026-11-01 实测单元 475、集成 110，总行覆盖 94.1%，`statemachine` 分支 100%。**前端已实现**：`frontend/` 含 24 个页面，2026-11-02 实测 `lint/test/build` 通过（Vitest 319），Playwright FT-01~FT-10 全部通过，截图与命令记录在 `文档/测试附件/2026-11-02/`；视觉规范与前端任务书在 `开发计划/前端/`（`01-视觉规范.md` 已与用户确认：清爽卡片、用户端底部标签栏、仅浅色）。**`tests/`（api/perf）、`deploy/nginx/` 尚未创建**；`deploy/sql/` 有 V1~V3（已在 MySQL 8.0.46 上验证，见《数据库设计说明书》第 11 章）；`deploy/docker/` 与 `scripts/` 已可用（见下文"本机环境"）。后端开发计划与各阶段任务书在 `开发计划/后端/`（主会话编排、子会话执行的分工方式见其 00-总计划）。

## 文档体系与口径规则（最重要）

`文档/` 下的文档有严格的优先级：

1. **`设计基线.md` 是唯一口径来源**：状态机（第 4 章）、表清单（5）、接口清单（6，57 个端点，`/ws` 不计入）、错误码（7）、页面清单（8，24 个）、口径登记册 C-01~C-29（9）、安全要点与袋码规则（10）、工程结构与本机环境（11）、测试口径（12）。
2. `需求规格说明书.md`（SRS）与 `系统设计说明书.md`（SDS）只展开描述，**不得改动基线的枚举、数值、编号**。需要改口径时：先改基线并在其第 13 章登记变更记录，再同步 SRS、SDS，并在各自的修订记录（SRS 文末、SDS 14.6）登记。
3. 正文只引用编号（C-xx、Txx、错误码、PG-xx、FR-xx），不重抄数值。代码中由 `application.yml`（`sems.*` 配置键）与枚举承载这些口径，键名与基线第 9 章一一对应，`ConfigContractTest` 校验一致性。

当前版本：基线、SRS 为 `1.0.0-rc.5`（C-21 并发口径改为两轮：首轮不超发，对账后重扫累计恰为 100），SDS 为 `1.0.0-rc.7`，《数据库设计说明书》为 `1.0.0-rc.4`（未涉及 C-21）。《数据库设计说明书》展开基线第 5 章的逐字段定义、索引与约束，与 `deploy/sql/V1__init_schema.sql` 一一对应，改表时两者同步修改。系统验收前保持 `-rc.N`，修订时 N 递增，验收发布时才定稿为 `1.0.0`。`审阅报告.md` 与 `审阅复评与处置记录.md` 记录了 rc.3→rc.4 的审阅与处置。`_归档/` 是历史版本与拼装中间件，不作口径；`调研/` 是旧版提炼与教训清单，只作背景。

修改文档后要保持的计数（可用脚本复核）：袋状态 8、订单状态 6、转移 T00~T17 共 18 行、合法 (状态, 事件) 组合 20、非法 101、表 11、接口 57、页面 24、FR 59（P0 48、P1 11）、错误码 25。SRS 各需求的测试类型列必须等于 SDS 13.1/13.2 对应行用例前缀的集合（缩写 UT/IT/API/FT/PT/ST）。

## 核心架构（后端已按此实现，见 SDS 第 2、3、7 章）

实现上的裁决（SDS 示例与约束矛盾处，见 `开发计划/后端/P2B-*.md` 第 1 节）：`statemachine` 不依赖 `module.*`，用自带的 `StateMachineMapper` 与 `BagSnapshot`；T00 建档加入调用方事务，其余事件每袋独立事务；补偿判定在 `BagStateMachine`，`StockGate.compensate` 只执行 INCR。集成测试共用一个 Testcontainers 库（`AbstractIT`，MySQL 带 `--default-time-zone=+08:00`），断言全局计数要用增量。

- **状态机单一入口**：所有袋状态变更只经 `statemachine/BagStateMachine.fire(bagCode, event, operator, payload)`；各业务模块只向 `TransitionRegistry` 注册规则（`TransitionRule`），不直接更新 `bag` 表或写 `bag_transfer_log`（`ArchitectureTest` 约束）。订单状态只在袋的转移里于同一事务内联动。
- **库存一致性**：数据库是权威，Redis `sems:stock:{stationId}` 只是申领闸门。T02 取袋在事务前用 Lua 预扣，失败同步补偿一次；真正防超发的是 `UPDATE bag ... WHERE status=前态 AND version=?`。其他转移在 `afterCommit` 调整 Redis 并推送 WebSocket，漂移由定时对账收敛。Redis 不可用时的降级规则见基线 4.5。
- **认证与权限**：不用 Spring Security 过滤链，用 `AuthInterceptor` + `@RequireRole`。JWT（HS256）每次请求回源 `sys_user` 比对 `token_version`；禁用账号返回 1005，其余令牌问题返回 1001。HTTP 状态由 `ErrorCode` 决定。
- **单一回收入口**：`POST /recycles` 按袋当前状态与订单状态路由到 T06/T07/T08。
- **安全约定**：客户端 IP 只经 `IpUtils` 从受信代理 127.0.0.1 取 `X-Real-IP`，禁止读 `X-Forwarded-For`；MyBatis 只用 `#{}`，不出现 `${`；手机号入库前掩码。审计统一走 `AuditService`。
- 后端包结构 `com.sems.{common,config,security,audit,statemachine,stock,push,module.*}`；前端 `src/{api,router,stores,constants,utils,components,layouts,views/{common,user,station,platform}}`，扫码逻辑在 `utils/scanner.js`。详见基线第 11 章。

## 技术栈（任务书规定，不得替换；偏离须登记基线第 13 章）

JDK 21；Spring Boot 3.5.x（不用 4.x）；MyBatis-Plus 3.5.x；JJWT 0.13.x；Testcontainers（MySQL 8.0 / Redis 7）；Vue 3.5 + Vite 8 + Pinia + Element Plus，纯 JavaScript；Vitest；Playwright；JMeter。不引入 Guava。

## 本机环境（Windows）

- JDK 21 在 `E:\tools-env\jdk-21.0.11+10`，以 `JAVA_HOME` 为准。**PATH 中第一个 `java` 是 Java 8**，不要直接调用 `java`。
- Node 24.16.0；MySQL、Redis 用 Docker Desktop 容器（Compose 项目 `sems-v1`），端口只绑定 127.0.0.1：**MySQL 3316、Redis 6389**。3306/6379 被旧版 0.1.3 的 `sems-mysql`/`sems-redis` 占用（`restart: unless-stopped`，Docker 启动即自启，位于 `E:\AI\DSH\...`），不要停用或删除它们及其 `sems-local-*` 卷，除非用户要求。
- 口令、端口、dev JWT 密钥只在 `deploy/docker/.env`（`db-up` 生成，gitignore）；后端经 `. .\scripts\dev-env.ps1` 取得 `SPRING_DATASOURCE_*` 等环境变量，以 `sems_app` 连接（无 DELETE、日志表无 UPDATE）。
- Maven 只用 Wrapper，PowerShell 中写 `.\mvnw.cmd`；`distributionUrl` 与依赖走阿里云镜像，npm 源写在 `frontend/.npmrc`（npmmirror）。
- 端口：后端 8080，前端 Vite 5173（代理 `/api`、`/ws`）。**Burp Suite 运行时占用 127.0.0.1:8080**，启动后端前关闭 Burp 或改其代理端口；`scripts/check-env.ps1` 会报出占用进程。
- PowerShell 调用原生命令时 `-h127.0.0.1` 这类"短选项紧跟数字"会被拆错，写成 `--host=127.0.0.1`。

## 命令（见 SDS 11.3、11.7、9.9）

后端命令在 `backend\` 下执行；并行构建可加 `"-Dsems.build.dir=target-xxx"` 隔离输出目录。覆盖率门禁默认开启（`jacoco.halt=true`）。

```
.\scripts\check-env.ps1                                     # 环境检查（JDK、Node、Docker、端口）
.\scripts\db-up.ps1 | db-down.ps1 | db-reset.ps1            # db-reset 只删 sems-v1 卷重建，SQL 脚本修改后使用；-Force 跳过确认
. .\scripts\dev-env.ps1                                      # 点引用，把 .env 导出为后端环境变量，并把 JDK 21 置于 PATH 首位
.\mvnw.cmd spring-boot:run -Dspring-boot.run.profiles=dev  # JWT 密钥由环境变量提供，不写入 application-dev.yml
.\mvnw.cmd clean verify                                     # 单元 + 集成测试 + JaCoCo 门禁
.\mvnw.cmd -Psecurity verify                                # OWASP Dependency-Check
npm run dev                                                 # 以下在 frontend\ 下
npm ci && npm run lint && npm run test && npm run build     # lint 含 scripts/check-style.mjs（色值、v-html、localStorage）
npm run e2e                                                 # Playwright，需先起后端；Vite 由配置自动起或复用
```

前端约定：颜色只在 `src/styles/tokens.css` 定义（`--sems-*`）；页面只调 `src/api/*.js`；可复用组合式函数也放 `utils/`（基线目录树无 `composables/`）。E2E/联调：种子账号均已改密，口令只在 `frontend/e2e/.accounts.local.json`（gitignore，勿打印）；验证码无测试开关，答案从 Redis `sems:captcha:<id>` 读（见 `e2e/helpers/captcha.js`）；登录限流 C-14（每 IP 每分钟 10 次），多会话联调时复用登录态。

SQL 脚本：`deploy/sql/V1__init_schema.sql`、`V2__init_data.sql`，以及在其后执行的授权示例 `V3__grants.sql.example`（口令不入库；本地由 `db-up` 自动以 `.env` 口令执行）。一致性巡检：`scripts/consistency-check.sql`（需先 `SET @max_holding=<C-01>`）。

## 验收要求

"构建通过"不等于验收：每个里程碑都要在真实浏览器打开关键页截图（1440×900 与 390×844，存入 `文档/测试附件/`）；测试报告的每条结论注明命令、版本、日期。覆盖率门禁：总行覆盖 ≥ 70%，`statemachine` 包分支覆盖 100%。
