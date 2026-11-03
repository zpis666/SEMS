# T3 性能测试（PT-01 ~ PT-05、NFR-PERF-01 ~ 05）

对应：SDS 12.4（PT 用例）、SRS NFR-PERF-01~05（rc.6）、设计基线 C-21（两轮口径）、4.3（回收与遗失）、4.5（库存一致性与对账）。
本目录只做测试与报告，不修改被测代码。精选结果与结论：`文档/测试附件/2026-11-03/perf/README.md`、`summary.md`。

## 1 前置条件

| 项 | 要求 |
| --- | --- |
| 中间件 | Docker Desktop 运行中；`sems-v1-mysql`（3316，MySQL 8.0.46）、`sems-v1-redis`（6389，Redis 7.4.11）健康。**不动**旧版 `sems-mysql` / `sems-redis` |
| 凭据 | `deploy/docker/.env` 存在。脚本只读取 `SEMS_APP_DB_PASSWORD`、`REDIS_PASSWORD`，PT-05 夹具另读 `MYSQL_ROOT_PASSWORD`；均不打印。`tests/.local/accounts.json` 含 `perf-admin`（由 `node tests/api/bootstrap.mjs` 登记） |
| 后端 | `backend/target-run/sems-backend-1.0.0.jar` 已构建（Spring Boot 3.5.16）。8083 不在时 `run-all.ps1` 以默认 profile（dev）启动，并放宽 `SEMS_RATE_LOGIN_PER_IP` / `SEMS_RATE_CAPTCHA_PER_IP`；取袋 20 次/分、查袋 60 次/分保持默认 |
| 工具 | Node 24（脚本零依赖）；JMeter 5.6.3 于 `E:\tools-env\apache-jmeter-5.6.3`；`JAVA_HOME=E:\tools-env\jdk-21.0.11+10`（脚本内设置）；PowerShell 7（`#Requires -Version 7`） |
| 端口 | 只访问 `127.0.0.1:8083`。8080、8082 属于其他测试线，`_env.mjs` 会拒绝连接 |

## 2 运行

```powershell
# 组 1：dev 配置（DEBUG 日志、Hikari 10），不限核
.\tests\perf\run-all.ps1 -CpuMode unlimited
# 组 2：dev 配置，8083 的 java 限定到逻辑核 0、1（ProcessorAffinity = 3）
.\tests\perf\run-all.ps1 -CpuMode 2core
# 组 3：prod-like 覆盖，限 2 逻辑核。8083 须先以下列参数启动（run-all 不替你改参数；run-all 在 8083 健康时沿用它）
.\scripts\run-backend.ps1 -Port 8083 -RedisDb 2 -Env @{ LOGGING_LEVEL_COM_SEMS='INFO'; SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE='20'; SERVER_TOMCAT_THREADS_MAX='200'; SEMS_RATE_LOGIN_PER_IP='1000000'; SEMS_RATE_CAPTCHA_PER_IP='1000000' }
.\tests\perf\run-all.ps1 -ProdLike -CpuMode 2core
# PT-01c：Redis 停止后的首轮（唯一停止 sems-v1-redis 的步骤；结束后立即恢复并核对）
.\tests\perf\run-pt01c.ps1 -CpuMode 2core
# 冒烟（小规模，只验证链路，结果不计入结论）
.\tests\perf\run-all.ps1 -CpuMode unlimited -Users 20 -Bags 10 -Pt02Users 5 -LoadThreads 2 -LoadDuration 15 -LoadWarmupS 3 -SpikeRuns 1 -ReconcileWaitS 5
```

各组内的顺序。站点与袋只能消耗一次，因此每段都先 `prepare.mjs` 重新造数：

| 组 | 段 | 内容 |
| --- | --- | --- |
| dev 两组 | A1–A3 | 造数 → PT-01 两轮（Node，spike 站）→ PT-01 首轮（JMeter，500 线程）→ 两项核对 → 重算 P95 |
| dev 两组 | B | 造数 → PT-01b（Node，**不在此等待对账**）→ PT-02a/b、PT-03、PT-04 → 常规查询 P95 → 取袋 P95 → 取袋结果核对 → PT-01b 定时对账核对（等待上限 `-ReconcileWaitS`，默认 720 s，自 PT-01b 结束起算） |
| prod-like | A1、read、borrow、PT-05 | A1 同上（仅一次）；read 与 borrow 复用 A1 的造数；PT-05 30 轮，夹具见 §6.14。**不含** PT-01b、PT-02/03/04 与定时对账核对 |
| PT-01c | — | 造数 → pre（Redis 在线）→ `docker stop sems-v1-redis` → burst（500 并发）→ `docker start`（finally）→ 等待 healthy → verify → summarize |

结果目录：`tests/perf/results/<时间>-<组>/`（gitignore），含 `run-all.log`、各步骤日志、`docker-stats.csv`、各 JSON、各 JMeter 计划子目录（jtl、`p95.json`、报告）与 `summary.md`。`summary.md` 由 `summarize.mjs` 生成，名称含 `attempt` 的目录被排除并在报告末尾列出。

## 3 脚本清单

| 文件 | 作用 |
| --- | --- |
| `_env.mjs` | 默认 8083 / Redis 库 2，禁止 8080 / 8082 |
| `lib.mjs` | 造数（经 API）、只读 SQL（`sems_app`）、Redis 库存键、一致性巡检、CSV/JSON、断言与分位数、发令枪 |
| `prepare.mjs` | 造数：8 个站点（每站一名站管，经 API 建档、入库，库存键预热为 IDLE 数）与 4 个用户池；读取类接口使用 spike 站站管令牌 |
| `pt01-two-round.mjs` | PT-01（`--variant spike`）与 PT-01b（`--variant 01b`）：首轮全部并发 → 必要时等待即时对账 → 第二轮逐个申领 → 终态断言 |
| `pt01b-reconcile.mjs` | PT-01b 的定时对账核对：轮询 DB 与 Redis，直到收敛或达到等待上限；证据取自后端日志 `库存对账修正 station=<id>` |
| `pt-concurrency.mjs` | PT-02a（真实闸门）/ PT-02b（库存键 50，穿过闸门）、PT-03（同用户额度）、PT-04（同幂等键） |
| `pt05-recycle-lost.mjs` | PT-05：30 轮，每轮新造站点、站管、用户与袋；取袋 → 启用登记 → 夹具回拨 → 同一瞬间回收与确认遗失；按终态分类 A / B / C-lost |
| `borrow-spike.jmx` | JMeter 版首轮：N 线程同步定时器发令，CSV 配对，`bizCode` 写入 jtl |
| `spike-check.mjs` | 核对 JMeter 结果：`--mode spike`（成功 ≤ 袋数、其余仅 4001/4002/4003、IDLE = 袋数 − 成功数）；`--mode borrow`（全部取样成功、撤回后 IDLE） |
| `borrow-p95.jmx` | 取袋 P95（NFR-PERF-05）：取袋 → 立即撤回循环，每次取样前定时 3 s |
| `read-p95.jmx` | 常规查询 P95（NFR-PERF-04）：站点列表、我的订单（用户令牌）；台账、流水（spike 站站管令牌） |
| `p95.mjs` | 从 jtl 独立重算统计，按时间剔除预热，可写出已剔除预热的 jtl 供 `jmeter -g` 交叉核对 |
| `pt01c.mjs` | PT-01c 三段（`pre` / `burst` / `verify`）；`burst` 先断言 Redis 不可达，否则拒绝执行 |
| `run-pt01c.ps1` | PT-01c 调度：造数 → pre → `docker stop sems-v1-redis` → burst → `docker start`（finally）→ 等待 healthy → verify |
| `summarize.mjs` | 汇总为 `summary.md`：PT 断言、JMeter 统计、95 分位交叉核对、资源峰值、数据库会话、PT-05、PT-01c |
| `run-all.ps1` | 组级串联（见 §2） |

## 4 造数规模（默认参数；每次运行的实际值写入 `tests/.local/perf/context.json`）

- 用户（每次造数 652 人，全部经注册 + 登录；注册与登录的验证码经 Redis 读取）：`spike` 池 500（PT-01 与 JMeter 首轮共用，每人每段至多取 1 只；合计 ≤ 3 = C-01）；`borrow` 池 100；`pt02` 池 50；`dedicated` 2（PT-03、PT-04 专用）。
- 站点与袋：`spike` 100、`jmeter` 100、`pt01b` 100、`borrow` 100；`pt02a`、`pt02b` 各 1；`pt03` 11；`pt04` 5；共 8 站。
- 每段（A1–A3、B、prod-like、PT-01c）各自一次造数；站点库存耗尽后不可复用。PT-05 每轮新造 1 站、1 站管、1 袋、1 用户。

## 5 结果判定（与 SDS 12.4 与 SRS 对照）

| 用例 | 断言 | 说明 |
| --- | --- | --- |
| PT-01 两轮（Node） | 首轮成功 ≤ 100；其余仅 4001/4002/4003；两轮后累计 = 100，IDLE = 0，Redis = 0，订单 = 100；一致性巡检（`@max_holding=3`）无违例 | dev 两组各 A1–A3 三次；prod-like 一次 |
| PT-01 首轮（JMeter） | 成功 ≤ 100；其余仅 4001/4002/4003；IDLE = 100 − 成功 | 同一时刻 500 线程，同步定时器发令；无第二轮，IDLE > 0 属预期，记为 advisory |
| PT-01b | 首轮成功 ≤ 100；两轮累计 100；定时对账后 Redis 收敛为 DB（NFR-REL-04） | Redis 预设 150；收敛由 `pt01b-reconcile.mjs` 核对，证据为 `库存对账修正` 日志行 |
| PT-02a（只剩一只空闲袋） | 硬：恰 1 人成功；该袋 DELIVERING；其余仅 4001/4002/4003；订单数 1。旧版“其余全部 4002”只作为 advisory 历史对照，rc.8 已替代，不影响判定 | 现行 SDS 12.4 rc.8 允许 4001/4002/4003；旧测试口径来自 SRS/SDS rc.6，见 §6.16 |
| PT-02b（库存充足） | 硬：恰 1 人成功；该袋 DELIVERING；其余仅 4001/4002（4001 表示读取时该袋已被其他并发请求取走） | 库存键预设 50，请求穿过闸门由条件更新裁决。SRS 写"其余返回 4002，少量 4001"，见 §6.16 |
| PT-03 | 成功 = 2；其余 4004；最终在持 = 3 | 同一用户先借 1 只，再并发 10 只 |
| PT-04 | 5 次均成功且同一订单号；1 个订单；Redis 净扣 1（5 → 4） | 同一 `clientRequestId` |
| PT-05 | 30 轮终态均属 {A、B、C-lost}；袋与订单不矛盾；Redis = DB IDLE；一致性巡检无违例。advisory：SDS 12.4"只有一个成功" | 路径 B（两者都成功）按基线 4.3 合法，与 SDS 不一致时记为口径差异，断言不改 |
| PT-01c | burst：成功 = 100，其余仅 4001/4002。verify：PING=PONG，验证码接口 code=0，健康 UP，IDLE = 0，订单 = 100，巡检无违例；ERROR 条数 advisory | §7 |
| NFR-PERF-04 | 常规查询 P95 < 500 ms（四个接口，剔除 10 s 预热） | `read-p95.jmx` |
| NFR-PERF-05 | 取袋 `POST /orders` P95 < 800 ms（稳态取袋-撤回循环） | `borrow-p95.jmx`。500 线程突发的 P95 另列，见 §6.5 |

## 6 偏差与口径说明（报告中需逐条注明）

1. **数据消耗**：每段重新造数（`run-all.ps1` 已包含）。同一批 `spike` 用户在 PT-01 与 JMeter 首轮之间会累积持有袋（至多 2 只），额度 C-01 不被突破。
2. **即时对账**：系统没有对账的 HTTP 端点。PT-01 两轮的实现：首轮结束后若 DB 与 Redis 不一致，最多等待 35 s 观察收敛；第二轮中的 4003 误拒（袋仍为 IDLE）会触发单站即时对账（C-27 冷却 30 s）后重试。这是基线 4.5 对账的即时触发形式（SDS 14.5 第 6 项）。
3. **PT-01b 的定时对账**：PT-01b 首轮后 Redis 残留偏高（预设 150，成功 100 后为 50），不触发即时对账（无 4003）。核对脚本在 PT-01b 之后等待 C-13 定时对账（cron 每 10 分钟，逐站顺序，每站约 1 s 读间隔）。收敛日志行的线程为定时作业线程（`job-`），不是即时对账线程，故收敛机制为**定时**。实测：不限核组 308 s，2 核组 372 s，均在上限 720 s 内。
4. **Redis 库存键预热**：造数后把 `sems:stock:{站点}` 设为 IDLE 数，与首次懒加载重建的结果相同，避免首轮混入重建分支。PT-02b 的库存键 50 为人为设定，让请求穿过闸门（真实闸门对 1 只袋只放行 1 人）。
5. **取袋 P95 的负载形态**：C-01（在持 ≤ 3）与 C-14（取袋 20 次/分/用户）限制了纯"持续取袋"，因此采用"取袋 → 撤回"循环（撤回即袋回空闲，T03）。CSV 行与袋一一对应，50 线程共享 100 行，每行每约 6 s 取一次，单用户约 10 次/分，低于 C-14。P95 只统计 `POST /orders`，撤回延迟单列。**500 线程同时发起的突发不是 NFR-PERF-05 的负载形态**：NFR-PERF-05 未规定并发画像；突发 P95（JMeter 首轮 `POST /orders`）单列为 advisory，待主会话裁决适用范围。
6. **预热**：`p95.mjs` 按首个取样时间剔除前 `--warmup-s` 秒（读取 10 s，ramp 5 s 位于其中）。JMeter 报告由剔除预热后的 jtl 经 `-g` 生成。
7. **JMeter 的错误计数**：JMeter 把 HTTP 409（业务拒绝）计为错误，故首轮 JMeter 的"错误率"含 4001/4002/4003；业务码分布以 `bizCode`（JSON 提取）为准，见 `spike-check.json`。`.bat` 在错误时仍返回 0，因此脚本以产出文件是否存在判定 JMeter 步骤是否成功。
8. **读取查询的身份**：台账与流水按任务书"站管台账"，以 spike 站站管身份查询（站管只能看本站，服务端强制）；订单与站点列表以普通用户身份查询。
9. **后台负载**：定时对账（每 10 分钟，逐站扫描全部站点）与超期作业（每小时）与压测同时运行，计入结果的背景负载，不另行排除。
10. **同机争用与 2 核口径**：本机为 16 逻辑核 / 15 GB，基线为 2C4G。JMeter、MySQL、Redis 与被测后端同机。"限 2 核"组仅把 8083 的 java 进程限定到逻辑核 0、1（`ProcessorAffinity = 3`）；JVM 启动时仍按 16 核探测（未加 `-XX:ActiveProcessorCount`），GC 与线程池不会收缩；内存与网络不受限。这是**偏悲观**的口径，不能等同 2C4G 独立服务器的结论。
11. **读取与取袋的 keep-alive**：`read-p95.jmx`、`borrow-p95.jmx` 为循环型线程组。JMeter 默认 `httpclient.reset_state_on_thread_group_iteration=true`，每轮迭代新建连接，耗尽 Windows 临时端口。首次读取运行出现 23.8% 的 `java.net.BindException`，该次结果作废，保留为 `B-group/read-attempt1-invalid`。之后的读取与取袋均以 `-Jhttpclient.reset_state_on_thread_group_iteration=false` 运行。
12. **取袋数据残留（重跑前的中断）**：不限核组的取袋首次运行中途停止，留下 1 只 DELIVERING 袋与 1 个 PENDING_USE 订单。重跑复用同一 `borrow.csv`，产生 21 次 409（4001）与 21 次撤回 404，计入结果。该次首跑保留为 `B-group/borrow-attempt1-churn`（0 失败）。因此不限核组的取袋结果核对**未通过**（42 条失败取样，见 `summary.md`），属测试数据残留，不是被测缺陷。2 核组与 prod-like 组使用新造数，失败为 0。重跑结束时的 3 只 DELIVERING 为 JMeter 停止时的在途请求。
13. **prod-like 组不是 prod profile**：该组 8083 以 **dev profile** 启动，仅覆盖 `LOGGING_LEVEL_COM_SEMS=INFO`、`SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=20`、`SERVER_TOMCAT_THREADS_MAX=200`（与默认值相同）。启动日志为 `The following 1 profile is active: "dev"`。因此 springdoc 仍开启，`application-prod.yml` 中的 `server.address`、`forward-headers-strategy`、`logging.file` 均未生效。覆盖前的早期版本脚本把该组标为"prod 同款、springdoc 关闭"，已更正（results 中的 summary 已重新生成）。
    - **Hikari 池大小的核对方法**：HikariCP 在 INFO 日志中只打印 `Starting` 与 `Start completed`，不打印池大小。本组改以 `information_schema.PROCESSLIST` 每秒采样 `sems_app` 的会话数（`db-connections.csv`）：峰值 21 = 池 20 + 1 个 Node `sql()` 短连接。`run-all.ps1` 只核对启动后日志中的 DEBUG 行为 0，不核对池大小。
    - **dev 两组的池大小**：`application-dev.yml` 未设置 Hikari，取默认值 10；dev 两组未做会话采样，此为默认值推断。
14. **PT-05 夹具（夹具直改库）**：每轮自造订单的 `bag_order.borrowed_at` 回拨 15 天，满足 C-04 的 14 天。回拨使用 `tests/api/cases/_db.mjs` 的 `backdateOrderBorrowed`，该函数以 **root** 连接（`MYSQL_ROOT_PASSWORD`）执行，偏离 `sems_app` 的最小权限约定；只作用于本轮自造订单，不改其他数据。
15. **PT-05 路径 B 未出现**：30 轮中全部为 A（回收先提交，4）或 C-lost（遗失先提交，回收败于条件更新，26），路径 B（两者都成功）为 0。B 按基线 4.3 合法，但未被实际触发，因此 B 的行为没有证据。
16. **PT-02 口径（两种情形）**：
    - (a) 库存充足（PT-02b，库存键 50）：原硬断言要求其余全部 4002，过严；4001 表示读袋时目标已被其他请求取走。现硬断言要求恰 1 人成功且其余只为 4001/4002，袋状态与订单数断言不变。复测限 2 核结果 `{0:1,4001:46,4002:3}`。
    - (b) 只剩一只空闲袋（PT-02a）：现行 SDS 12.4 rc.8 允许其余为 4001/4002/4003。JSON 中保留的 advisory 仍是 rc.6 的"其余全部 4002"历史断言，false 不代表当前失败；复测为 `{0:1,4001:47,4003:2}`。
17. **整组复跑**：同一配置的整组第二次运行未做。PT-01 的重复性由组内 A1–A3 三次给出（dev 两组）；两组配置之间的差异（CPU 限制）与 prod-like 组（日志级别与池大小）分别对照。

## 7 PT-01c 的流程、结果与解读

1. 造数并记录 pre 基线（Redis 在线，令牌此时取得；Redis 停止后登录会返回 5000）。
2. `docker stop sems-v1-redis`；`burst` 先用 PING 断言 Redis 不可达，否则中止；500 并发首轮只使用 HTTP 与 `sems_app` 的只读 SQL。
3. `docker start sems-v1-redis`（在 `finally` 中执行，即使首轮失败也会恢复），轮询至 `healthy`。
4. `verify`：PING=PONG；验证码接口（经 Redis 读写）code=0；DB IDLE、订单数；一致性巡检；统计停止期间 8083 日志中的 WARN 与 ERROR 条数。

初测结果（修复前，`20261103-193034-prod-like-2core-pt01c`）：burst 的 500 个请求全部在客户端 30 s 超时（码 -1）；verify 时 IDLE = 3、订单 = 97，两项终态断言未通过。Redis 键 `sems:stock:270` = 3，与 DB IDLE 一致；巡检无违例；验证码接口与健康检查正常。

停止期间的日志（8083 INFO 日志，`tests/.local/backend-8083.log`，收尾时已删除）显示：19:31:42 Redis 停止，Lettuce 开始重连，19:31:42–19:32:00 三次重连失败（WARN "Cannot reconnect"，全部为 Lettuce 连接监视器输出）；19:32:16.6 重连成功；19:32:17.149–19:32:18.144 之间 97 笔订单落库。日志中**没有**应用层的 "Redis 不可用，申领跳过闸门" WARN，也没有 ERROR。

解读：
- **不超发成立**：成功 97 ≤ 100，DB 与 Redis 一致。
- **降级未按设计发生**：基线 4.5 与 SDS 7.2.9 要求 Redis 连接类异常在降级点被捕获、跳过闸门并记 WARN。本次请求没有收到异常，而是在 Lettuce 中排队，直到 Redis 恢复才执行，客户端在 30 s 时已放弃。这是 **D-perf-01**，见 `文档/测试附件/2026-11-03/perf/README.md`。
- 剩余 3 只 IDLE 的成因无法从现有证据确定：INFO 日志不记录逐请求结果，且首轮之后没有重试。

V4 修复后复测（`20261103-203223-prod-like-2core-pt01c`）：`run-pt01c.ps1 -CpuMode 2core` 的 burst / verify 阶段退出码分别为 1 / 1；500 请求成功 100，业务码分布 `{0:100,4001:332,4002:43,-1:25}`，P50 4386 ms、P95 5273 ms。Redis 降级相关 WARN 合计 1093 行（匹配 Redis 不可用或跳过闸门，未单独统计库存闸门 WARN），ERROR 0 行；verify 时 PING=PONG、验证码 code=0、IDLE=0、订单=100、一致性巡检 0 违例。Redis `docker start` 退出码 0，脚本内 health 与外部收尾状态均为 `healthy`。D-perf-01 的 Redis 排队挂起路径已有修复证据，但 PT-01c 因 25 个 `code=-1` 仍未通过。`request()` 将 `fetch` 异常映射为 `status=0/code=-1`；未记录逐请求 cause，故传输失败的根因未定位。

## 8 已更正与未执行项

- **已更正**：前版 README 称"PT-05 由后端集成测试 IT-08 覆盖"，这是错误的。后端没有并发 IT 覆盖 PT-05（主会话已确认）。PT-05 现由 `pt05-recycle-lost.mjs` 在 prod-like 组执行 30 轮。
- **未执行**：
  - 同一配置的整组第二次运行（见 §6.17）。
  - prod-like 组的 prod profile 本体（`server.address=127.0.0.1`、`forward-headers-strategy=none`、springdoc 关闭、`logging.file`），见 §6.13。
  - dev 两组的 Hikari 池会话采样（见 §6.13）。
  - PT-05 路径 B（见 §6.15）。
  - PT-01c 修复后复测仅做一次；没有为定位 25 个传输层 `-1` 再次停止 Redis，也没有改并发或超时。
  - 2C4G 独立机器上的测量。

### run-pt01c.ps1 退出码修复与隔离验证

此前脚本会在 burst、verify 失败后继续运行 summarize，最后由 summarize 的退出码覆盖失败状态。现已修为分别记录 burst、verify、summarize、docker start 与 Redis health 结果；仍先在 burst 后通过 `finally` 恢复 Redis，再执行 verify 和 summarize 以保留证据。任一阶段非 0、docker start 非 0 或 health 未恢复时，脚本记录各阶段状态并以非 0 终止；全部成功才返回 0。

只对脚本副本执行了隔离 stub 验证，命令为 `pwsh -NoLogo -NoProfile -File tests/.local/pt01c-stub-validation/run-tests.ps1`，退出码 0。6/6 场景通过：全成功返回 0；burst、verify、summarize 任一失败均返回非 0；docker start 失败与 health 未恢复也均返回非 0。验证同时确认 Redis start/health 检查先于 verify，summarize 在 verify 后仍执行。测试副本中的 node、docker、HTTP、进程、PID 读取与 sleep 全由函数 stub 接管；未调用真实 Node、Docker、网络或压测。

该验证只覆盖脚本控制流，**V4 性能负载没有重跑**；真实 PT-01c 历史结果与 `execution.json` 中的 `runnerReturnCode: 0` 均保留不变。该 JSON 的命令路径已修正为实际 `tests/perf/run-pt01c.ps1`。

## 9 文件

- 原始结果：`tests/perf/results/`（gitignore，README 仅说明用途）。
- 令牌、手机号、袋码：`tests/.local/perf/`（gitignore）。V4 收尾时删除其中的 CSV，需要复跑时由 `prepare.mjs` 重新生成。
- 8083 日志：`tests/.local/backend-8083.log*`（gitignore）。V4 收尾时已删除；仅保留精选报告中的 WARN/ERROR 计数。
- 精选结果：`文档/测试附件/2026-11-03/perf/`（README.md、summary.md、`groups/` 下的小 JSON 与 CSV；不放原始 jtl 与 HTML 全量报告）。
