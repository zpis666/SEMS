# R 修复轮次（测试发现 → 修复 → 复测）

> 日期：2026-11-03。依据：`文档/测试报告.md` 第 4 章（主会话已逐项核对代码，缺陷成立）。口径只认 `文档/设计基线.md`；本轮只改后端代码、测试与 `文档/openapi.json`，**不改 `文档/` 下的设计文档**（主会话统一修订）、`pom.xml`（主会话已改）、`frontend/`、`deploy/`、`scripts/`、`CLAUDE.md`。
> 环境与礼让规则同 `00-总计划.md` §2（PowerShell 7、JDK 21、只用 `backend\mvnw.cmd`、不碰 `sems-v1-*` 与旧版容器、口令不打印）。

## 0 通用规则

- **两阶段**。阶段 1（现在）：只读代码与编辑代码/测试，**不要运行 mvnw、node、docker**（本机正在做性能测量，编译也会污染数据）。写完停下并汇报，主会话在本机空闲后通知你进入阶段 2 跑测试。
- 阶段 2 的命令（各代理用自己的构建目录，互不覆盖）：
  - 只编译：`cd backend; .\mvnw.cmd -B -q "-Dsems.build.dir=target-<任务号>" test-compile`
  - 单元测试：`.\mvnw.cmd -B "-Dsems.build.dir=target-<任务号>" test -Dtest=<类名>[,<类名>] -Djacoco.skip=true -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoSpecifiedTests=false`
  - 集成测试（Testcontainers，需 Docker）：`.\mvnw.cmd -B "-Dsems.build.dir=target-<任务号>" verify -Dtest=NoSuchTest -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoSpecifiedTests=false -Dit.test=<IT类名>[,<IT类名>] -Djacoco.skip=true`（若 `-Djacoco.skip` 与门禁配置冲突，改用 `-Djacoco.halt=false`）。`surefire.failIfNoSpecifiedTests` 为 R3 实测所需，避免 Surefire 在仅选集成测试时提前失败。
  - **不要**跑全量 `verify`，不要 `-DskipTests` 交差；全量由主会话最后统一跑。
- 只改本任务列出的文件；需要改别处先在汇报里说明。新增测试放 `backend/src/test/java/com/sems/{unit,integration}/` 下既有包结构中，命名与邻近测试一致；注释用中文、风格与周边一致、不加多余注释。
- 修复后必须有**能在修复前失败、修复后通过**的测试；不得为了变绿改弱既有断言。既有测试若因行为变更必须调整，逐条列出并说明理由。
- 汇报（中文，≤30 行）：改动文件清单、每个缺陷的修复方式、新增/修改的测试、阶段 2 实际执行的命令与结果、遗留问题。

## R1 安全三项（D-SEC-01、D-SEC-02、D-SEC-03）

构建目录 `target-r1`。可改：`security/AuthInterceptor.java`、新增 `security/` 下的请求结束清理过滤器、`common/GlobalExceptionHandler.java`、`module/maintenance/service/MaintenanceService.java`、`module/allocation/service/AllocationService.java`、`security/DataScopeChecker.java`（仅在必要时），以及对应测试。

1. **D-SEC-01 匿名拒绝审计归属错误**。根因：`AuthInterceptor.preHandle` 认证通过后 `CurrentUser.set`（第 69 行），随后第 6~8 步可抛 1006/2001/5001；`preHandle` 抛异常时 Spring 不会对该拦截器调用 `afterCompletion`，ThreadLocal 残留到同线程的下一个请求。修复（两处都做）：
   - `preHandle` 入口第一行 `CurrentUser.clear()`；
   - 新增 `OncePerRequestFilter`（Spring Bean，order 最高优先级），`finally { CurrentUser.clear(); }`，兜底所有路径（含非 HandlerMethod、异常）。
   测试：单元测试——先 `CurrentUser.set(某用户)`，再以无 `Authorization` 头调用 `preHandle`（`@RequireRole` 的处理器），断言抛 1001 且此刻 `CurrentUser` 为空；过滤器单元测试——链中抛异常后 `CurrentUser` 已清空；`ArchitectureTest`、`ApiAnnotationCoverageIT` 等既有约束不得破坏。
2. **D-SEC-02 数据权限校验先于状态校验**（基线 4.5 步骤 1 规定注册表未命中返回 4001，故只在**服务层入口**补站点归属校验，不改 `statemachine`）：
   - `MaintenanceService.repair / repairComplete / scrap`：调用 `fire` 前按袋码查袋，**袋存在且不属本站** → `dataScope.requireOwnStation(bag.getStationId())` 抛 2002；袋不存在则保持原行为（交给 `fire` 返回 3002）。查袋用只读 Mapper/Repo，不得更新 `bag` 表。
   - `AllocationService.dispatch`：`requireOrder(id)` 后立即 `scope.requireOwnStation(order.getFromStationId())`（整请求 403/2002，不逐袋）；`receive`：`requireOwnStation(order.getToStationId())`；`lost`（仅平台）、`cancel` 不变。注意 `dispatch` 在 `finish=true` 且 `bagCodes` 为空时也走同一校验。
   - 既有 IT/UT 中若有断言"无关调拨单上逐袋 2002"，改为"整请求 HTTP 403、code 2002，且未处理任何袋"，并说明。
   - 新增 IT：站管 A 对站 B 的 **PENDING_IN 袋** 报修/修复/报废 → 403/2002，袋状态不变，审计 DENIED 且错误码为 2002（不是 4001）；站管 A 对无关调拨单（B→C）出库、核收 → 403/2002。
   - 残留（不修，写入汇报）：批量接口（入库、回收、消毒、盘点）中他站袋若不处于该事件的合法前态，仍先返回逐袋 4001（基线 4.5 步骤 1，仅暴露"袋不处于该状态"，不改数据）。
3. **D-SEC-03 参数类型转换错误回显类名**。`GlobalExceptionHandler.onBindingError` 对 `FieldError.isBindingFailure()`（类型转换失败）返回固定文案 `"参数 <字段名> 格式不正确"`（字段名取 DTO 属性名，不回显用户输入、不含类名）；其余校验失败仍返回注解里的中文 message。测试：MockMvc 或 IT，`GET /api/v1/bags?status=' OR 1=1--`、`?stationId=abc` 返回 400/3001，`message` 不含 `java.`、`com.sems`、`Failed to convert`、输入原文。

## R2 功能与契约三项（D-T1-01、D-T1-03、openapi 导出）

构建目录 `target-r2`。可改：`module/order/service/OrderService.java`、`module/order/service/OrderAdminService.java`、`module/order/dto/OrderQuery.java`（仅必要时）、新增订单筛选共用类（放 `module/order/` 内）、`module/stockrecord/dto/StockRecordQuery.java`、`src/test/.../OpenApiContractIT.java`、订单相关 IT、`文档/openapi.json`（只由 `OpenApiContractIT` 重新生成，**不要手改**）。

1. **D-T1-01 `GET /orders/mine` 筛选参数被忽略**。现状：`OrderService.mine()` 只用 `status`。修复：让 `mine` 支持 `OrderQuery` 声明的 `orderNo`、`bagCode`、`status`、`orderType`、`overdue`、`beginTime`、`endTime`、`stationId`（借/还/回收站点之一，与 A36 语义一致；本人订单范围 `user_id = 当前用户` 永远追加）。把 `OrderAdminService.list` 与 `mine` 重复的筛选条件抽成共用方法，避免复制（排序仍各自：`mine` 按 `created_at` 降序，管理侧按 `borrowed_at` 降序，保持不变）。测试：在 `OrderQueryIT`（或同包 IT）里为 `mine` 的**每个**筛选参数各写一条独立用例（IT-14 口径），含"他人订单不会因筛选而出现"。
2. **D-T1-03 OpenAPI 的流水方向枚举含 `NONE`**。在 `StockRecordQuery.direction` 加 `io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"IN", "OUT"})`（springdoc 注解，依赖已在 classpath），不改 `StockDirection` 枚举。`OpenApiContractIT` 增加断言：导出的 `StockRecordQuery`/参数里 `direction` 枚举为 `[IN, OUT]`。
3. **openapi.json 导出含随机端口**。`OpenApiContractIT.export` 写文件前，把根节点 `servers` 规范化为固定值 `[{"url":"http://localhost:8080","description":"本地开发"}]`（`ObjectNode.putArray`），使多次构建输出一致、无无意义 diff；测试里断言导出内容不含随机端口（正则 `localhost:\d{5}`）。阶段 2 运行该 IT 后，`git diff -- 文档/openapi.json` 只应出现 `direction` 枚举与 `servers` 两处变化，如还有别的 diff 逐条说明。

## R1+ 主会话追加（已落实）

- `GlobalExceptionHandler`：`HttpMediaTypeNotSupportedException` 并入 `onRequestShapeError`，错误的 `Content-Type` 返回 400/3001，不再落入 `Exception` 兜底的 500/5000（并写 ERROR 堆栈日志）；`InjectionIT` 新增 `unsupportedContentTypeIsClientErrorNot5000`。
- 测试脚本的期望已按新口径更新（主会话改）：`tests/api/cases/04-袋.mjs` API-袋-19b、`06-回收.mjs` API-回收-07b（整单 3001，合格袋未被处理）、`09-调拨.mjs` API-调拨-08/14（整单 403/2002）；`tests/api/security/cases/authz.mjs` ST-02-13/16（整单 403/2002 + DENIED 审计，袋状态不变）、`exposure.mjs` ST-09-01（错误 Content-Type 须 400/3001）。

## R3 Redis 不可用时快速降级（D-perf-01，来自 T3 的 PT-01c）

构建目录 `target-r3`。可改：新增 `config/RedisConfig.java`、新增 `common/RedisFailures.java`、`application.yml`（仅加 `spring.data.redis.*`）、`stock/StockGate.java`、`security/RateLimiter.java`、`security/TokenBlacklist.java`，以及对应测试（新增 `unit/` 与 `integration/` 用例，既有测试只在行为确需变更时调整并说明）。

**事实（主会话已核对代码与 T3 证据 `文档/测试附件/2026-11-03/perf/README.md` §4 D-perf-01）**：Redis 停止后 500 个申领请求全部挂起（客户端 30 秒超时），Redis 恢复后排队的命令才执行（97 笔订单落库），日志没有"申领跳过闸门"WARN。基线 4.5 要求 Redis 不可用时跳过闸门、黑名单与限流放行、验证码拒绝。
**根因**：`application*.yml` 没有任何 `spring.data.redis.*`，也没有自定义 Lettuce 客户端——命令超时取 Lettuce 默认值（约 60 秒），断线重连期间 `DisconnectedBehavior` 默认为 ACCEPT_COMMANDS（命令排队），因此既不超时也不抛异常，降级代码拿不到异常；每个挂起请求还占一个 Tomcat 线程，且每个鉴权请求都要先查黑名单，整个 API 随之不可用。现有集成测试只用"`tryDeduct` 返回 false"模拟降级（`MassBorrowNoGateIT`），没有覆盖真实断线。

**修复（三件事必须同时做，缺一不可）**：
1. `application.yml` 加 `spring.data.redis.timeout: 3s`、`spring.data.redis.connect-timeout: 2s`（防止连接"挂住"而不断开的情形无限等待）。
2. 新增 `config/RedisConfig`：一个 `LettuceClientConfigurationBuilderCustomizer` Bean，把 `ClientOptions` 设为 `autoReconnect(true)`、`disconnectedBehavior(REJECT_COMMANDS)`（断线期间立即拒绝命令，不排队）、`socketOptions` 连接超时 2 秒。注意：自定义 `clientOptions` 会替换 Spring Boot 按属性构建的那一份，所以连接超时要自己写进 `SocketOptions`；命令超时在 `LettuceClientConfiguration` 里，由属性 `timeout` 提供，不受影响。
3. **统一的"Redis 不可用"判断**：新增 `common/RedisFailures.isUnavailable(Throwable)`，沿 cause 链判断，为真的类型：Spring 的 `RedisConnectionFailureException`、`QueryTimeoutException`，Lettuce 的 `RedisConnectionException`、`RedisCommandTimeoutException`，以及**普通的** `io.lettuce.core.RedisException`（`REJECT_COMMANDS` 抛的是 "Currently not connected. Commands are rejected."，被 Spring 包成 `RedisSystemException`，不属于上面任何一类，不处理的话快速失败反而变成 5000）；为假：`io.lettuce.core.RedisCommandExecutionException`（服务端回复的错误，如 Lua 脚本错误，属业务/编程错误必须上抛）、`BizException`、其他运行时异常。`StockGate.isConnectionFailure` 改为委托给它；`RateLimiter.check` 与 `TokenBlacklist.isDenied` 现在只捕获 `RedisConnectionFailureException | QueryTimeoutException`，改成 `catch (RuntimeException e) { if (!RedisFailures.isUnavailable(e)) throw e; … }`，WARN 文案保持。验证码（Redis 不可用 → 5000）与对账等其他用法保持现状。

**测试（修复前必失败、修复后通过）**：
- `unit/.../RedisFailuresTest`：参数化，覆盖上面每一类真/假。
- `unit/.../RedisConfigTest`：把 Customizer 应用到 `LettuceClientConfiguration.builder()`，断言 `disconnectedBehavior == REJECT_COMMANDS`、`autoReconnect`、连接超时 2 秒。
- `integration/RedisOutageIT`（新增，继承 `AbstractIT`）：**优先**用一个独占的 `GenericContainer("redis:7")`（口令与 `AbstractIT` 的 Redis 保持一致，先读 `AbstractIT`/`ApiSupport`），在子类的 `@DynamicPropertySource` 里覆盖 `spring.data.redis.host/port`，类上加 `@DirtiesContext`；流程：先建好同一站点的两只 IDLE 袋（同站的袋必须在第一次取袋前建好，库存闸门首次取袋时按数据库空闲数建键）、取得用户令牌并成功取第一只袋（闸门开着），然后 `redis.stop()`（容器停止，TCP 断开），再断言：用同一令牌取第二只袋 → HTTP 200 且订单落库、袋 `DELIVERING`，且整个请求在 5 秒内返回（修复前会一直挂起）；`GET /api/v1/users/me` 带原令牌 → 200（黑名单放行）。**退而求其次**（独占容器接线耗时过长）：用共享 Redis 容器的 docker `pause`/`unpause`（`finally` 里一定 unpause）测超时路径，并在汇报里明说只覆盖了超时路径，断线路径留给系统级复测（V4：`tests/perf/run-pt01c.ps1`）。
- 既有测试必须保持通过：`StockGateIT`、`RateLimitIT`、`AuthIT`、`MassBorrowNoGateIT`、`ArchitectureTest`、`ConfigContractTest`。

阶段 1（编辑）与阶段 2（编译和测试）本任务书规定的方式相同，但 R3 可在确认接口回归（V1）结束后**自行**进入阶段 2：编辑完成后，用 `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'tests.api.run\.mjs' }` 检查，若还有该进程说明 V1 在 8080 上跑限流用例（对 CPU 抖动敏感），用 Monitor 的 until 循环等它结束，不要 sleep 轮询；之后在 `target-r3` 下编译并运行上述测试。**不得**触碰 8080、8082 两个实例与 `backend/target-run`、`target-fix`；**不要**停止或重启任何 Docker 容器（`RedisOutageIT` 用的是测试自己启动的独占容器，不是 `sems-v1-redis`）。

## 阶段 2（主会话执行）

全量 `.\mvnw.cmd -B "-Dsems.build.dir=target-fix" clean verify`（约 1.5~3 分钟，含 R1~R3）→ 失败则按归属恢复对应修复代理处理 → 通过后停止 8080/8082（它们占用 `target-run` 里的 jar），把 `target-fix` 的 jar 换入 `backend/target-run`，再进入阶段 3。R1+R2 的首轮已于 2026-11-03 通过：单元 478、集成 124，总行覆盖 94.64%（其中一条 `OrderQueryIT` 用例的夹具有缺陷，已由主会话修正）。最终 R1~R3 构建于同日 20:08:47 通过：单元 499、集成 125，总行覆盖 94.67%，状态机分支 100%；已替换 `target-run` 并核对 SHA-256，见 `文档/测试附件/2026-11-03/baseline/final-build.json`。

R3 集成测试接线补记：独占 Redis 的实际实现覆盖 `spring.data.redis.url`，并断言连接工厂实际端口；原任务书的 host/port 会被 `AbstractIT` 同名 `@DynamicPropertySource` 覆盖。独占容器 `stop()` 已实测通过，未执行 `pause`，超时路径只做单元验证。

## 阶段 3 复测（V1~V4，修复后；每条线一个新代理）

通用：只测试并报告，不改被测代码（`backend/`、`frontend/`）与 `文档/` 下设计文档；断言失败先分诊——**测试期望写错**（改期望并在 README 注明原因）还是**真实缺陷**（保持失败、如实记录，不得放宽）；所有数字来自实际输出；口令、令牌不得打印。执行顺序：**V4 先独占运行**（会停止 `sems-v1-redis`，期间不得有任何其他测试或后端实例在用 Redis），**然后 V1 独占运行，最后 V2 与 V3 并行**（单号计数器在各后端 JVM 内存里，多个实例同时写库会重号，见测试报告 D-T1-04）。所有复测都在含 R1~R3 的最终 jar 上进行；V1 在只含 R1+R2 的 jar 上已跑过一次（251/251 通过，结果保留在其 README 的"首次复测"一行），这里在最终 jar 上重跑一次作为最终证据。

| 线 | 做什么 | 期望 |
| --- | --- | --- |
| V1 接口回归 | 8080 实例（Redis 库 0，修复后的 jar）上运行 `node tests/api/run.mjs --publish` 一次；把 `文档/测试附件/2026-11-03/api/README.md` 顶部加"修复后复测"一节（环境、前后对比：251 用例 247→全部通过的变化、被改期望的用例清单与原因），并给 §4 每条缺陷标注状态（D-T1-01 已修复；D-T1-02、D-T1-05 已由基线 rc.6 裁决并改期望；D-T1-03 已修复，核对 `文档/openapi.json` 中 `StockRecordQuery.direction` 枚举为 IN/OUT；D-T1-04 设计限制；D-T1-06 接受） | 退出码 0，`failed=0`，端点 57/57，三方比对一致，一致性巡检无违例 |
| V2 安全复测 | 8082 实例（Redis 库 1）上设置 `SEMS_BASE_URL=http://127.0.0.1:8082`、`SEMS_REDIS_DB=1`，运行 `node tests/api/security/run-security.mjs` 一次（约 10 分钟）；再运行 `node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent`（修复后应退出码 0）；更新 `文档/测试附件/2026-11-03/security/README.md`：顶部加"修复后复测"一节，§4 每条缺陷标注状态（D-SEC-01/02/03 已修复；D-SEC-04 中的 text/plain→5000 已修复，405/415/容器 HTML 页接受；D-SEC-05 设计限制），NFR-SEC-04/05/08/09 对照表更新 | 退出码 0，159 用例（含新增断言）全部通过；复现脚本退出码 0 |
| V3 Nginx 复测 | `node tests/nginx/verify.mjs` 运行一次（用修复后的 `backend/target-run` jar，prod profile）；更新 `文档/测试附件/2026-11-03/nginx/README.md` 顶部加"修复后复测"一节（一段话 + 结果表），其余内容不动 | 29/29；冒烟 console error 与 CSP 违规 0；prod 后端日志 WARN/ERROR 0 |
| V4 性能复测（Redis 降级 + PT-02） | 先把 `tests/perf/pt-concurrency.mjs` 里 PT-02b 的硬断言改为"其余只为 4001（读袋时该袋已被取走）或 4002"（PT-02a 为 4001/4002/4003），`summarize.mjs` 里对应的 advisory 文案同步（依据：SDS 12.4 PT-02 已按实测改写，修复前限 2 核组的 `{0:1,4001:20,4002:29}` 是合法结果，原断言过严）；用最终 jar 起 8083（`.\scripts\run-backend.ps1 -Port 8083 -RedisDb 2 -Env @{ SEMS_RATE_LOGIN_PER_IP='1000000'; SEMS_RATE_CAPTCHA_PER_IP='1000000'; LOGGING_LEVEL_COM_SEMS='INFO'; SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE='20'; SERVER_TOMCAT_THREADS_MAX='200' }`）；`.\tests\perf\run-pt01c.ps1 -CpuMode 2core`（约 5 分钟，会停止并恢复 `sems-v1-redis`，恢复失败须立刻在汇报里写明）；随后 `prepare.mjs` + `pt-concurrency.mjs` 在限 2 核下重跑 PT-02a/b、PT-03、PT-04 各一次（参数与 `run-all.ps1` 一致）；更新 `文档/测试附件/2026-11-03/perf/README.md`：顶部加"修复后复测"一节，把 D-perf-01 标为已修复并附前后对比（修复前：500 个请求全部 30 秒超时、0 成功；修复后的成功数、各码分布、P50/P95、日志里"跳过闸门"WARN 条数），PT-02b 行与 PT-01c 行更新，新增 `groups/pt01c-after-fix/` 与 `groups/pt02-after-fix/`（小 JSON，≤ 300 KB）；收尾停止 8083、删除 `tests/.local/backend-8083.log*` 与 `tests/.local/perf/*.csv`（含令牌与手机号） | PT-01c：不挂起，成功数 100（其余只为 4001/4002），日志出现"Redis 不可用，申领跳过闸门"WARN，ERROR 0，Redis 恢复后验证码接口 code 0；PT-02b 通过；PT-03、PT-04 通过 |

汇报格式同 `00-总计划.md` §6（中文，≤ 30 行）。

## 本轮收尾状态（2026-11-03）

| 环节 | 实际结果 | 证据 |
| --- | --- | --- |
| 最终构建 / 换 jar | 单元 499、集成 125，行覆盖 94.67%、状态机分支 100%；源/目标 jar 哈希一致 | `文档/测试附件/2026-11-03/baseline/final-build.json` |
| V4 | 部分通过；PT-02a/b、03、04 通过；PT-01c 成功 100，但有 25 次传输层失败，保持失败；Redis 已恢复 healthy，8083 已停 | `文档/测试附件/2026-11-03/perf/` |
| V1 | 251/251、57/57，端点三方一致、巡检 0 违例；8080 已停 | `文档/测试附件/2026-11-03/api/` |
| V2 | 159/159；匿名审计并发复现退出 0，120 条匿名审计错误关联用户 0；8082 已停 | `文档/测试附件/2026-11-03/security/` |
| V3 | 29/29；双视口各 13 步，console/CSP 错误 0、prod WARN/ERROR 0；临时拓扑已清理 | `文档/测试附件/2026-11-03/nginx/` |

PT-01c 的外层退出码覆盖问题已修正，隔离 stub 6/6 场景通过，未重跑真实性能负载；原外层返回 0、内部 burst/verify 返回 1 的记录保留。完整结论、剩余依赖门禁命中和限制见 `文档/测试报告.md`。本轮于 2026-11-03 提交至 `test/v1.0.0-regression`（`a547af5`），后按用户合并意向快进合入本地 `main`，包含前端提交 `3262c3c`；未推送，维持验收前 rc 状态。合并时与已测分支的代码树完全一致，合并后仅更新分支状态文档，未重跑测试。
