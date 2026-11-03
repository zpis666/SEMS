# T3 性能测试精选结果（2026-11-03）

## 修复后复测（V4，2026-11-03）

复测使用含 R1–R3 的最终 JAR（SHA-256 `870EAFC37D9F2B247826D39FBEAEECD8AC858C226992A484D47D252A2C4A2755`），8083 / Redis DB 2，Java PID 52648 亲和性掩码 3（限 2 逻辑核）。

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `.\scripts\run-backend.ps1 -Port 8083 -RedisDb 2 -Env @{ SEMS_RATE_LOGIN_PER_IP='1000000'; SEMS_RATE_CAPTCHA_PER_IP='1000000'; LOGGING_LEVEL_COM_SEMS='INFO'; SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE='20'; SERVER_TOMCAT_THREADS_MAX='200' }` | 0 | `/api/health` 为 UP；PID 52648；最终 JAR 校验值如上 |
| `.\tests\perf\run-pt01c.ps1 -CpuMode 2core` | PowerShell 调用 0；内部 burst 1、verify 1 | PT-01c 未通过：500 请求中成功 100，分布 `{0:100,4001:332,4002:43,-1:25}`；P50 4386 ms、P95 5273 ms；Redis 降级相关 WARN 合计 1093 行（匹配 Redis 不可用或跳过闸门，未单独统计库存闸门 WARN），ERROR 0 行。verify：Redis PONG、验证码 code 0、IDLE 0、订单 100、一致性违例 0。脚本没有把内部阶段退出码向外传播，判定以 JSON 中的检查为准 |
| `node tests\perf\prepare.mjs --users 500 --bags 100 --pt02-users 50` | 0 | 造数 652 用户、8 站 |
| `node tests\perf\pt-concurrency.mjs --run tests/perf/results/20261103-203500-pt02-after-fix` | 0 | 18 条硬断言全部通过；1 条旧版 PT-02a advisory 为 false，不计入总判定；PT-02b、PT-03、PT-04 通过 |
| `node tests\perf\summarize.mjs tests/perf/results/20261103-203500-pt02-after-fix --cpu-mode 2core --label 'V4 修复后 PT-02/03/04 · 限 2 核'` | 0 | 生成 `summary.md`；advisory 标记已由 rc.8 替代 |
| `.\scripts\run-backend.ps1 -Port 8083 -Stop` | 0 | 已停止 PID 52648；8083 listener 0、PID 文件不存在、JMeter Java 进程 0 |

`run-pt01c.ps1` 在 finally 中 `docker start sems-v1-redis` 返回 0，脚本内健康状态为 `healthy`；收尾外部核验为 `running healthy`。PT-01c 的 25 个 `-1` 来自 HTTP helper 的 `fetch` catch（`status=0`），本轮结果未保存逐请求异常原因，因此不把它归因于后端缺陷，也不把 PT-01c 记为通过。D-perf-01 的 Redis 排队挂起现象已修复；Redis 降级相关 WARN 合计 1093 行（匹配 Redis 不可用或跳过闸门，未单独统计库存闸门 WARN），ERROR 0 行。PT-01c 整体仍因 25 个传输层失败未通过。

PT-02b 新结果为 `{0:1,4001:46,4002:3}`：4001 表示读袋时该袋已被并发请求取走，按更新后的硬断言通过。PT-02a 为 `{0:1,4001:47,4003:2}`；JSON 中旧版“其余全部 4002”advisory 为 false，但 SDS 12.4 rc.8 已允许 4001/4002/4003，因此该 advisory 只是旧口径历史对照，不构成本轮失败。PT-03 为 `{0:2,4004:8}`、在持 3；PT-04 为 `{0:5}`、1 个订单、Redis 净扣 1。

精选证据：`groups/pt01c-after-fix/` 与 `groups/pt02-after-fix/`。原始结果分别保留于 `tests/perf/results/20261103-203223-prod-like-2core-pt01c/` 与 `tests/perf/results/20261103-203500-pt02-after-fix/`。

线别：T3 性能测试。对应：SDS 12.4（PT-01~PT-05）、SRS NFR-PERF-01~05（rc.6）、基线 C-21、4.3、4.5。
结论：**部分通过**。两个 dev 组的 C-21 两轮口径（不超发、累计 100、IDLE 与 Redis 归零）与 NFR-PERF-04 通过；稳态取袋 P95 与 PT-05 通过。V4 后 PT-02b 通过，D-perf-01 的 Redis 降级路径已修复；PT-01c 因 25 个传输层 `-1` 仍未通过。D-perf-02（低，建议）保留为配置建议。全部数字同机、16 逻辑核，"限 2 核"为进程亲和性限制，**不等同 2C4G 独立服务器**。三组历史数据见 §3 表与各组 `groups/<组>/summary.md`，V4 数据见顶部及新增证据目录。

## 1 环境版本

| 项 | 值 |
| --- | --- |
| 日期 | 2026-11-03 |
| 操作系统 / 机器 | Windows 11 Pro 10.0.26300；16 逻辑核 / 15 GB（非 2C4G） |
| Node | v24.16.0 |
| JDK | OpenJDK 21.0.11（`E:\tools-env\jdk-21.0.11+10`） |
| JMeter | 5.6.3（`E:\tools-env\apache-jmeter-5.6.3`） |
| 后端 | `backend/target-run/sems-backend-1.0.0.jar`；Spring Boot 3.5.16；Lettuce 6.6.0；端口 8083；Redis 库 2 |
| MySQL | 8.0.46（容器 `sems-v1-mysql`，3316，账号 `sems_app`） |
| Redis | 7.4.11（容器 `sems-v1-redis`，6389） |

三组配置（同一 jar，差异仅在下表）：

| 组 | CPU | 日志 | Hikari 池 | Tomcat 线程上限 | springdoc | 运行目录（`tests/perf/results/`） |
| --- | --- | --- | ---: | ---: | --- | --- |
| dev-unlimited | 不限（16） | DEBUG（`com.sems=debug`） | 10（默认，未采样） | 200（默认） | 开 | `20261103-184324-group-unlimited` |
| dev-2core | 2（掩码 3） | DEBUG | 10（默认，未采样） | 200（默认） | 开 | `20261103-190114-group-2core` |
| prod-like-2core | 2（掩码 3） | INFO | 20（会话采样峰值 21） | 200（默认） | 开 | `20261103-192139-prod-like-2core` |

prod-like 组是 **dev profile 加三项覆盖**（`LOGGING_LEVEL_COM_SEMS=INFO`、`SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=20`、`SERVER_TOMCAT_THREADS_MAX=200`），**不是 prod profile**：`server.address`、`forward-headers-strategy`、`logging.file` 未生效，springdoc 仍开启。dev-2core 与 prod-like 之间只差日志级别与池大小，其余同机、同 CPU 限制。

## 2 执行的命令与结果

| 命令（在 worktree 根目录执行） | 退出码 | 输出摘要 |
| --- | --- | --- |
| `.\tests\perf\run-all.ps1 -CpuMode unlimited` | 未记录（步骤级结果见 `run-all.log`） | A1–A3、B 全部执行；PT-02/03/04 总判定通过；取袋结果核对未通过（残留数据，见 §5） |
| `.\tests\perf\run-all.ps1 -CpuMode 2core` | 未记录 | 步骤执行完毕；PT-02/03/04 未通过（PT02B 硬断言，`{0:1, 4001:20, 4002:29}`）；取袋核对通过 |
| `.\tests\perf\run-all.ps1 -ProdLike -CpuMode 2core` | 未记录 | A1、read、borrow、PT-05 执行；PT-05 30/30 轮，总判定通过 |
| `.\tests\perf\run-pt01c.ps1 -CpuMode 2core` | burst 1；verify 1（脚本日志） | burst 500 请求全部码 -1（30 s 超时）；`docker stop` 与 `docker start` 退出码 0；容器 healthy；verify 未通过（IDLE 3，订单 97） |
| `node tests\perf\prepare.mjs`（每段） | 0 | 每段造数成功：用户 652，站点 8 |
| `node tests\perf\summarize.mjs <运行目录>` | 0 | 各组 `summary.md`；prod-like 与 PT-01c 两份在收尾时用修正后的标签重新生成 |
| `node tests\perf\p95.mjs <jtl>` 与 JMeter `-g` 报告交叉核对 | 0 | 三组共 25 个标签，JMeter pct2 与 p95.mjs P95 相差 0.0–0.1% |
| `docker exec sems-v1-redis redis-cli -n 2 GET sems:stock:270`（只读） | 0 | `3`，与 DB IDLE 3 一致（收尾时后端已停止） |
| 8083 日志窗口核对（只读，`grep`） | 0 | 停止期间 WARN 3 行（均为 Lettuce 重连监视器输出），ERROR 0 行；DEBUG 0 行 |
| 8083 启停 | — | dev 实例（PID 45000）在 prod-like 组前以 `run-backend.ps1 -Port 8083 -Stop` 停止；prod-like 实例（PID 33364）在 PT-01c 后停止。收尾时 8083 不可达，无 8083 的 java 进程，无 JMeter 进程。8080、8082 的 java 进程属其他测试线，未动 |

## 3 用例结果

| 用例 | dev-unlimited | dev-2core | prod-like-2core |
| --- | --- | --- | --- |
| NFR-PERF-01 / PT-01 两轮（Node） | **通过**：首轮成功 99 / 100 / 99；累计 100 / 100 / 100；IDLE 0；Redis 0 | **通过**：首轮 99 / 98 / 99；累计 100 / 100 / 100；IDLE 0；Redis 0 | **通过**：首轮 100；累计 100；IDLE 0；Redis 0 |
| PT-01 首轮（JMeter，500 线程） | 首轮成功 100 / 98 / 97（不超发）；无第二轮，IDLE 0 / 2 / 3 | 98 / 100 / 99（不超发）；IDLE 2 / 0 / 1 | 100（不超发）；IDLE 0 |
| PT-01b（Redis 预设 150） | **通过**：首轮成功 100；定时对账 308 s 后 Redis 收敛为 DB（0） | **通过**：首轮成功 100；定时对账 372 s 后收敛为 0 | 未执行（精简组不含） |
| PT-02a（只剩一只空闲袋） | **通过**（硬断言）：`{0:1, 4001:1, 4003:48}`；旧版 advisory 与之不符，rc.8 已替代 | **通过**（硬断言）：同左；旧版 advisory 同上 | V4 复测：`{0:1, 4001:47, 4003:2}`；18 条硬断言全过，旧版 advisory false 不计入判定 |
| PT-02b（库存键 50） | **通过**：`{0:1, 4002:49}` | 修复前：`{0:1, 4001:20, 4002:29}` 因原断言过严失败；V4 复测：`{0:1, 4001:46, 4002:3}`，硬断言通过 | 未执行 |
| PT-03（同用户额度） | **通过**：成功 2，4004 ×8，在持 3 | **通过**：同左 | 未执行 |
| PT-04（同幂等键） | **通过**：5 次成功，1 个订单，Redis 5 → 4 | **通过**：同左 | 未执行 |
| PT-05（回收与确认遗失并发，30 轮） | 未执行 | 未执行 | **通过**：A 4、B 0、C-lost 26、ILLEGAL 0；巡检 0 违例；错误码 `{回收0/遗失4002: 4, 回收4002/遗失0: 26}` |
| PT-01c（Redis 停止后首轮，同一 prod-like 实例） | 未执行 | 未执行 | 首测：500 个请求均超时、0 成功，见 D-perf-01。V4：100 成功；`{0:100,4001:332,4002:43,-1:25}`；P50/P95 为 4386/5273 ms，Redis 降级相关 WARN 合计 1093（匹配 Redis 不可用或跳过闸门，未单独统计库存闸门 WARN），ERROR 0；仍未通过（25 个 `-1`） |
| NFR-PERF-04 常规查询 P95 < 500 ms（四接口） | **通过**：最大 134 ms（`/bags`）；错误 0 | **通过**：最大 354 ms（`/bags`）；错误 0 | **通过**：最大 391 ms（`/bags`）；错误 0 |
| NFR-PERF-05 取袋 P95 < 800 ms（稳态取袋-撤回循环，`POST /orders`） | **通过**：39 ms；取袋核对未通过（残留数据，§5） | **通过**：77 ms；核对通过（4076 取样，0 失败） | **通过**：34 ms；核对通过（4140 取样，0 失败） |
| 突发 `POST /orders` P95（500 线程，JMeter 首轮，advisory） | 2239 / 2130 / 2200 ms | 2875 / 2884 / 3296 ms | 2997 ms |

三组的 C-21 逐项判定、P95 明细与资源峰值见各组 `groups/<组>/summary.md`。

## 4 发现

**D-perf-01（中，已修复）：Redis 不可用时申领请求挂起，未按基线 4.5 / SDS 7.2.9 快速跳过闸门**

- 现象：Redis 于 19:31:42 停止后，500 个申领请求全部在客户端 30 s 超时（无应答，码 -1）。8083 日志中没有"Redis 不可用，申领跳过闸门"WARN，只有 Lettuce 连接监视器的三次重连失败 WARN（19:31:42–19:32:00）。19:32:16.6 Redis 恢复后，97 笔订单的 `borrowed_at` 落在 19:32:17.149–19:32:18.144，即排队的命令在重连后被执行。
- 复现：`.\tests\perf\run-pt01c.ps1 -CpuMode 2core`（结果 `20261103-193034-prod-like-2core-pt01c`）。
- 期望：基线 4.5 与 SDS 7.2.9 要求 `tryDeduct` 捕获 `RedisConnectionFailureException` / `QueryTimeoutException` 后返回 false，跳过闸门，记 WARN，申领只靠条件更新。
- 实际：没有连接类异常抛出；Lettuce 在断连时缓冲命令。`application*.yml` 中没有 `spring.data.redis.*` 配置，命令超时取 Lettuce 默认值（推断约 60 s，未核对 Lettuce 源码）。
- 修复后复测：`.\tests\perf\run-pt01c.ps1 -CpuMode 2core`；500 请求成功 100，分布 `{0:100,4001:332,4002:43,-1:25}`；P50 4386 ms、P95 5273 ms；Redis 降级相关 WARN 合计 1093 行（匹配 Redis 不可用或跳过闸门，未单独统计库存闸门 WARN），ERROR 0 行。verify 的 Redis PONG、验证码 code 0、IDLE 0、订单 100、一致性巡检 0 违例均通过。
- 修复前后对比：修复前 500 请求全部客户端 30 s 超时、0 成功，且无降级 WARN；修复后已观测到降级路径及 100 个成功订单，DB 与 Redis 恢复并一致。原“Redis 命令排队至恢复”现象不再出现。
- PT-01c 仍未全通过：25 个请求返回 `code=-1` / `status=0`，即 `request()` 的 `fetch` catch 分支；JSON 未保存这些请求的逐条异常 cause，根因尚未定位。该结果作为剩余传输层失败保留，未放宽断言或把 PT-01c 标记通过。证据见 `groups/pt01c-after-fix/`。

**D-perf-02（低，建议）：dev 配置的 DEBUG 日志记录了敏感参数**

- 现象（覆盖前计数，原始日志已删除）：dev 组 8083 日志 509 MB，DEBUG 行 2,537,935；bcrypt 哈希格式 11,661 行；11 位数字串（`1[3-9]` 开头）23,070 行。后者按正则计数，未逐条核实是否为手机号。prod-like 覆盖后（INFO）同一正则计数为 0 / 0。
- 建议：dev 配置不输出参数级 SQL 日志；或对口令哈希与手机号做掩码。仅限本机开发环境。

**未发现**：超发、重复订单（PT-04）、在持额度突破（PT-03）、PT-05 非法终态、袋与订单矛盾、Redis 与 DB 的 IDLE 在 C-21 两轮后不一致。

**待主会话裁决（口径，不作缺陷）**

1. NFR-PERF-05 的适用负载：稳态取袋 P95 为 34–77 ms；500 线程同时突发时 `POST /orders` P95 为 2.1–3.3 s。NFR-PERF-05 未规定并发画像。
2. PT-02a：历史运行按 rc.6 记录过 SRS/SDS 码值差异；SDS 12.4 rc.8 已明确允许 4001/4002/4003。V4 的 4001/4003 分布符合该口径；旧版 advisory false 仅作历史对照。
3. PT-02b（限 2 核）：V4 分布中 4001 占 46/49 个失败响应，按已更新的硬断言（其余仅为 4001/4002）通过；SRS 的“少量 4001”没有量化阈值，当前按 SDS 12.4 rc.8 与测试任务书判定。
4. PT-05：SDS 12.4 写"只有一个成功"，而基线 4.3 的路径 B（两者都成功）为合法终态。实测 30 轮无 B，路径 B 未被触发。
5. prod-like 组不是 prod profile，是否需要以真正的 prod profile 复跑一次作为正式证据。

## 5 偏差与未覆盖项

详细说明见 `tests/perf/README.md` §6、§8。要点：

- **同一配置的整组复跑未做**，PT-01 的重复性由 dev 两组内的 A1–A3 三次给出。prod-like 组只跑一次。
- **prod-like 组不是 prod profile**（见 §1）；dev 两组的 Hikari 池大小未做会话采样，按默认值 10 记录。
- **不限核组取袋核对未通过**：首跑中途停止，留下 1 只 DELIVERING 袋与 1 个 PENDING_USE 订单，重跑复用同一 CSV，产生 21 次 409 与 21 次撤回 404。该次首跑保留为 `B-group/borrow-attempt1-churn`（0 失败）。属测试数据残留，不是被测缺陷。P95 统计含这些快速拒绝的样本，未单独重算剔除后的值。
- **读取 keep-alive 偏差**：首次读取运行出现 23.8% `BindException`（临时端口耗尽），作废，保留为 `B-group/read-attempt1-invalid`。之后以 `-Jhttpclient.reset_state_on_thread_group_iteration=false` 运行。
- **PT-02b 修复前失败已复测通过**：旧断言要求其余全为 4002，修复后允许合法的 4001/4002 竞争结果；详见顶部 V4 与 `groups/pt02-after-fix/`。
- **PT-05 夹具直改库**：回拨 `borrowed_at` 使用 `tests/api/cases/_db.mjs` 的 root 连接，偏离 `sems_app` 最小权限约定，仅作用于本轮自造订单。
- **PT-01c 修复后复测一次**：脚本已按 finally 恢复 Redis；25 个传输层 `-1` 的逐请求 cause 未保存，未再次停止 Redis追查，未降低并发或改超时。
- **同机争用**：JMeter、MySQL、Redis 与后端同机。"限 2 核"组仅限制 8083 的 java 进程亲和性，JVM 仍按 16 核探测，GC 与线程池不收缩，内存与网络不受限，偏悲观。不能等同 2C4G 独立服务器。
- **单次运行**：prod-like 组的读取与取袋各一次，其数字的置信度低于 dev 组。

## 6 证据清单

精选文件（相对仓库根目录，合计约 280 KB，不含原始 jtl 与 HTML 报告）：

- `文档/测试附件/2026-11-03/perf/groups/dev-unlimited/`：`summary.md`；A1–A3 的 `pt01-spike`、JMeter 的 `spike-check` 与 `p95`；`pt01-01b`、`pt-concurrency`、`pt01b-reconcile`；`read-p95`、`borrow-p95`、`borrow-check`；`docker-stats.csv`；两份被排除的尝试 `excluded-*-p95.json`。
- `文档/测试附件/2026-11-03/perf/groups/dev-2core/`：同上（不含被排除的尝试）。
- `文档/测试附件/2026-11-03/perf/groups/prod-like-2core/`：`summary.md`；A1 的 `pt01-spike`、JMeter 的 `spike-check` 与 `p95`；`read-p95`、`borrow-p95`、`borrow-check`；`pt05.json`；`db-connections.csv`（sems_app 会话采样）；`docker-stats.csv`。
- `文档/测试附件/2026-11-03/perf/groups/pt01c/`：`summary.md`；`pt01c.json`、`pt01c-burst.json`、`pt01c-state.json`；`run-pt01c.log`、`docker-stop.log`、`docker-start.log`。
- `文档/测试附件/2026-11-03/perf/groups/pt01c-after-fix/`：`execution.json`、`pt01c.json`、`pt01c-burst.json`；文件均小于 300 KB。
- `文档/测试附件/2026-11-03/perf/groups/pt02-after-fix/`：`execution.json`、`pt-concurrency.json`；文件均小于 300 KB。

原始结果（gitignore，不入附件）：`tests/perf/results/20261103-*`。被排除的运行目录：`20261103-191718-prod-like-2core-attempt1-aborted`（Hikari 日志核对失败，中止）；以及各冒烟目录（未计入）。

8083 日志 `tests/.local/backend-8083.log*` 与令牌、手机号所在的 `tests/.local/perf/*.csv` 已于收尾时删除，见 `tests/perf/README.md` §9。
