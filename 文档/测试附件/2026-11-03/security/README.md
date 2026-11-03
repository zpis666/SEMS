# T2 安全测试（ST-01~ST-10 与补充项，2026-11-03）

## 修复后复测（最终 jar，2026-11-03）

- 命令：`$env:SEMS_BASE_URL='http://127.0.0.1:8082'; $env:SEMS_REDIS_DB='1'; node tests/api/security/run-security.mjs`；退出码 **0**。
- 结果：**159/159 通过、失败 0**；ST-01 58/58、ST-02 17/17、ST-03 14/14、ST-04 8/8、ST-05 16/16、ST-06 9/9、ST-07 8/8、ST-08 4/4、ST-09 7/7、ST-10 5/5、SUP 13/13。安全证据记录器统计端点 65，此数不替代系统 57 个契约端点清单；契约三方比对见接口回归附件。
- D-SEC-01 并发复现：`node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent`；120 条匿名 1001 审计中 user_id 非空 0 条，退出码 **0**（未复现）。
- 复测状态：D-SEC-01/02/03 已修复；D-SEC-04 的 text/plain 请求现在为 HTTP 400 / code 3001，405/415 与容器 HTML 错误页按既有口径接受；D-SEC-05 是单实例单号生成的设计限制。
- 首轮修复前的 155/159 结果及失败证据保留在下文与 `summary-before-fix.json`、`role-matrix-result-before-fix.md`。§2、§3.1~§3.2 中的失败描述属于首轮历史；§3.3、§4 的状态和 §6 的汇总已更新到本次最终结果。
- 原始证据：`tests/evidence/security/20261103-205028/`；精选复测证据：`evidence-key/after-fix/`。
- 精选体积控制：ST-09-01 中两处重复的 6,291,456 字符超大请求体已替换为摘要，`selection` 保存载荷字节数、SHA-256 及完整原始 JSON 的路径/哈希。响应、断言和通过结果逐项核对未改变，完整原始证据保留；本安全附件目录约 224 KB，小于 5 MB。
- 脱敏核对：原始证据 161 个文件中，未掩码手机号、Bearer/JWT、明文 password/token/captchaCode 字段命中均为 0；核对过程只输出计数。

> 任务书：`开发计划/测试/T2-安全测试.md`；总计划：`开发计划/测试/00-总计划.md`；口径：SDS 9.x、12.7、12.5，基线第 6、7、10 章，SRS NFR-SEC-01~15。
> 执行：T2 测试子代理，工作区 `.claude/worktrees/test-regression`（分支 `test/v1.0.0-regression`）。只测试并报告，未修改 `backend/`、`frontend/`、设计文档、`scripts/`、`tests/api/lib/`。
> 脚本：`tests/api/security/run-security.mjs`（+ `cases/*.mjs`、`role-matrix.json`）。
> 首轮修复前结论：**部分通过**。第 4、5 轮各为 155/159、4 条失败（第 4 个失败格是 D-SEC-01 的不同矩阵单元）；脚本退出码 1，未放宽断言。首轮结果仅作为历史基线。

## 1 环境版本

| 项 | 版本 / 信息 |
| --- | --- |
| 日期 | 2026-11-03（Asia/Shanghai） |
| Node | v24.16.0 |
| JDK | 21.0.11（`E:\tools-env\jdk-21.0.11+10\bin\java.exe -version`） |
| 后端 | `sems-backend` 1.0.0，Spring Boot 3.5.16，dev profile，`backend/target-run/sems-backend-1.0.0.jar`，SHA-256 `870EAFC37D9F2B247826D39FBEAEECD8AC858C226992A484D47D252A2C4A2755`，**127.0.0.1:8082**，Redis 库 **1**（本次 PID 51520；完成后已停止） |
| MySQL | 8.0.46（容器 `sems-v1-mysql`，127.0.0.1:3316；与 T1/T3 共用库 `sems`） |
| Redis | 7.4.11（容器 `sems-v1-redis`，127.0.0.1:6389） |
| 被测实例隔离 | V1/8080 与 V4/8083 已释放；本线用 8082 / Redis 库 1，V3 Nginx 使用 prod 容器 / Redis 库 3，在本线前半程并行。脚本默认拒绝 8080 与库 0；完成后 8082 无监听 |
| 机器规格 | 16 逻辑 CPU / 15 GB 内存（`os.cpus()`、`os.totalmem()` 实测）。非 2C4G，对安全结论无影响（安全用例不以性能为判据） |
| 运行时长 | 最终复测约 623 秒（含任务书要求的限流窗口、验证码过期 185 秒及 WebSocket 心跳等待）；完整执行 |

## 2 执行的命令与结果

### 2.1 实际执行的命令

| 命令（工作区根目录） | 退出码 | 输出摘要 |
| --- | --- | --- |
| `$env:JAVA_HOME='E:\tools-env\jdk-21.0.11+10'; .\scripts\run-backend.ps1 -Port 8082 -RedisDb 1` | 0 | 8082 健康检查就绪，Redis 库 1 |
| `$env:SEMS_BASE_URL='http://127.0.0.1:8082'; $env:SEMS_REDIS_DB='1'; node tests/api/security/run-security.mjs`（修复后最终复测） | 0 | **159/159 通过，失败 0**；证据 `tests/evidence/security/20261103-205028/` |
| `$env:SEMS_BASE_URL='http://127.0.0.1:8082'; $env:SEMS_REDIS_DB='1'; node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent` | 0 | 120 条匿名 1001 审计，user_id 非空 0 |
| `.\scripts\run-backend.ps1 -Port 8082 -Stop` + 8082 监听查询 | 0 | 8082 已停止，无监听 |
| `node --check tests/api/security/run-security.mjs tests/api/security/cases/*.mjs`（修复前） | 0 | 9 个模块语法检查通过 |
| `node -e "JSON.parse(...role-matrix.json)"` | 0 | 57 行、编号唯一 |
| `SEMS_BASE_URL=http://127.0.0.1:8082 SEMS_REDIS_DB=1 node tests/api/security/run-security.mjs`（修复前第 4 轮） | 1 | 159 条：通过 155，失败 4（ST-01-A55、ST-02-09、ST-02-13、ST-09-07）；证据 `tests/evidence/security/20261103-173424/` |
| 同上（修复前第 5 轮，复跑） | 1 | 159 条：通过 155，失败 4（ST-01-A25、ST-02-09、ST-02-13、ST-09-07）；证据 `tests/evidence/security/20261103-174503/` |
| 诊断脚本（并发模式，非用例；执行时为 `tests/.local/repro-attr2.mjs`，现整理为 `tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent`） | 0 | 并发 40 次越权 + 40 次匿名交替 ×3：120 条匿名 1001 审计，**120 条 user_id 均为 524**（D-SEC-01 复现） |
| 诊断脚本（顺序模式，非用例；执行时为 `tests/.local/repro-attr.mjs`，现为同一脚本 `--mode=sequential`） | 0 | 顺序交替 10 次：0 条归属错误（顺序请求很少复用同一工作线程，见 D-SEC-01） |
| `git grep -i -n x-forwarded-for -- backend/src/main`（ST-08-04） | — | 1 处命中，为 `backend/src/main/java/com/sems/common/IpUtils.java:10` 的 Javadoc 注释；读取 XFF 的调用行 0 处 |
| `git grep -F '${' -- backend/src/main/resources/mapper` 与注解 SQL 扫描（ST-08-04） | — | MyBatis `${}` 0 处 |
| `git grep -l` 私钥头、JWT 密钥形态、口令字面量；`git ls-files -- deploy/docker/.env tests/.local tests/evidence`（SUP-REPO-01） | — | 私钥头 0；JWT 密钥形态 0；口令字面量 0（仅列文件名，未打印内容）；上述路径未被跟踪 |
| `docker exec -e MYSQL_PWD sems-v1-mysql mysql -usems_app ... "DELETE FROM bag WHERE 1=0"`（及 `audit_log`、`bag_transfer_log` 的 DELETE/UPDATE，均 `WHERE 1=0`，SUP-DB-02~05） | 非 0 | 4 条均被拒，错误为 1142（command denied）；正对照 `SELECT COUNT(*) FROM bag` 成功（SUP-DB-01）。`WHERE 1=0` 保证即使权限误授也不改动数据 |
| `docker exec ... mysql -uroot`（只读计数，ST-05-00/99） | 0 | `information_schema` 中 `sems` 库 11 张表；11 张表行数在注入前后不减少 |
| `node tests/.local/evcheck.mjs tests/evidence/security/20261103-174503` | 0 | 161 个证据文件：含 `Bearer ey` 的 0；未掩码手机号 0；含 JWT 密钥字面量 0；未打码的 password/token/captchaCode 字段 0 |
| `docker exec sems-v1-mysql mysql --version`；`docker exec sems-v1-redis redis-server --version` | 0 | 8.0.46；7.4.11 |

### 2.2 证据记录的规模（第 5 轮）

- 证据文件 161 个（含 `summary.json`、`role-matrix-result.md`），共 13.3 MB，记录请求步骤 786 次。
- ST-01 矩阵 225 次 HTTP 请求；ST-05 注入请求 314 次（ST-05-01~13 为 306 次）；ST-06 请求 98 次；ST-07 请求 46 次。

### 2.3 两次运行是否一致

- 第 4 轮与第 5 轮：通过 155、失败 4，两次一致。
- **确定性的 3 条失败完全相同**：ST-02-09、ST-02-13、ST-09-07。
- **第 4 个失败格不同**：第 4 轮为 ST-01-A55（`GET /stats/turnover` 的匿名拒绝审计），第 5 轮为 ST-01-A25（`POST /bags/stock-in` 的匿名拒绝审计）。两者是同一缺陷（D-SEC-01）的不同单元。该缺陷在开发调试轮次中的出现数量随工作线程分配而变：调试第 3 轮 15 格、第 4 轮 1 格、第 5 轮 1 格。因此结论以"每轮至少 1 格、机制已复现"表述，而非固定格数。
- 三轮开发调试（证据 `20261103-164517`、`20261103-170105`、`20261103-172131`，另有 `20261103-172004`、`20261103-172035` 两次夹具失败）中的失败均已定位为测试侧问题或夹具问题，见 §5，**不计入结论**。

## 3 用例结果

### 3.1 首轮修复前按线汇总（第 5 轮；第 4 轮相同，仅 ST-01 的匿名审计格不同）

| 线 | 用例 | 通过 | 失败 | 备注 |
| --- | --- | --- | --- | --- |
| ST-01 垂直越权（矩阵 57 端点 × 4 身份 + S01） | 58 | 57 | 1（ST-01-A25） | HTTP 判定 228 格中 225 格执行（另 3 格由 ST-04 覆盖），225 格全部符合；1 格的审计归属失败（D-SEC-01） |
| ST-02 水平越权 | 17 | 15 | 2（ST-02-09、ST-02-13） | 失败为 D-SEC-02 |
| ST-03 令牌伪造 | 14 | 14 | 0 | 含正对照 ST-03-00 |
| ST-04 会话吊销 | 8 | 8 | 0 | 登出 3 身份、禁用 1005、自禁 3001、改密、改绑站点、重置+1006 |
| ST-05 SQL 注入 | 16 | 16 | 0 | 13 个列表接口全部筛选/排序参数；库完整性通过 |
| ST-06 参数篡改与枚举 | 9 | 9 | 0 | 枚举、超长、越界、校验位、70 次枚举限流、赋值攻击 |
| ST-07 暴力破解与限流 | 8 | 8 | 0 | 锁定、枚举、验证码错误/重放/过期、11 次/分、21 次/分 |
| ST-08 IP 伪造 | 4 | 4 | 0 | 直连局域网地址（见 §5）、XFF 忽略、静态检查 |
| ST-09 信息泄露 | 7 | 6 | 1（ST-09-07） | 失败为 D-SEC-03 |
| ST-10 WebSocket | 5 | 5 | 0 | 无首帧 4401、错误令牌 4401、正确令牌 PONG、用户不可收他人事件、禁用后下一次心跳断开 |
| 补充（DB 权限、仓库扫描、审计、密码策略） | 13 | 13 | 0 | — |
| **合计** | **159** | **155** | **4** | 退出码 1 |

### 3.2 ST-01 角色矩阵（首轮修复前）

矩阵逐格结果见 `role-matrix-result.md`（57 行，按基线第 6 章"角色"列整理为 `tests/api/security/role-matrix.json`）。期望定义：允许身份不得得到 1001/2001；未授权的已登录身份须得 403/2001；匿名须得 401/1001；基线标注为"匿名"的 4 个端点（A01、A02、A03、A57）对四种身份均不得得到 1001/2001。

- HTTP 层：225 格全部符合期望。**未发现越权放行**（USER/STATION_ADMIN 访问平台接口，STATION_ADMIN 访问用户接口，USER 访问站管接口，均为 2001）。
- 审计层：每个拒绝都应在审计库中有对应 DENIED 记录。已登录身份（本账号 user_id）的拒绝全部恰好 1 条，ST-01-S01 同样通过；匿名（user_id 应为空）的拒绝存在归属错误，见 D-SEC-01。

### 3.3 NFR-SEC-01~15 对照（修复后最终复测）

| NFR | 要点 | 用例 | 结果 | 说明 |
| --- | --- | --- | --- | --- |
| 01 | JWT 固定 HS256；篡改、alg=none、过期 → 1001 | ST-03-00~10 | 通过（14/14） | 密钥长度与启动失败属 UT，本线未执行 |
| 02 | 会话吊销；禁用 → 1005 | ST-04-01~08 | 通过（8/8） | 角色变更本线未单独测（测改绑站点） |
| 03 | 连续失败锁定；应用层 5001；Nginx 429 | ST-07-01~08 | 通过（应用层 8/8） | Nginx 层（C-22）属 T4，本线未执行 |
| 04 | 57 端点角色矩阵 | ST-01-A01~A57、ST-01-S01 | 通过（58/58） | 修复后匿名拒绝审计 user_id 为空；D-SEC-01 concurrent 复现未复现 |
| 05 | 水平越权，每类资源至少一条 | ST-02-01~17 | 通过（17/17） | D-SEC-02 原失败用例 ST-02-09、13 通过 |
| 06 | SQL 注入；`${}` 0 处；排序白名单 | ST-05-00~99、ST-08-04 | 通过 | 注入未改变查询语义，表结构与行数未受影响 |
| 07 | 参数篡改；每个筛选字段测试 | ST-05-01~13、ST-06-01~09 | 通过（ST-05 16/16，ST-06 9/9） | 13 个列表接口的全部筛选参数覆盖 |
| 08 | 手机号掩码；异常无堆栈；health 仅 UP | ST-09-01~07 | 通过（7/7） | D-SEC-03 原失败用例 ST-09-07 通过；手机号掩码检查通过 |
| 09 | 写操作与拒绝留痕；DB 账号仅 INSERT/SELECT | SUP-AUD-01~02、SUP-DB-02~05、ST-02 | 本线执行项通过 | D-SEC-01/02 复测通过；审计队列满与 180 天保留仍未测 |
| 10 | 客户端 IP 只取 X-Real-IP（受信代理）；禁止读 XFF | ST-08-01~04 | 通过（4/4） | 经 Nginx 的一半属 T4 |
| 11 | 绕过网关：生产 127.0.0.1 绑定、端口扫描 | 未执行 | — | 部署核查属 T4；dev 实例监听非回环地址已由 ST-08-01 观察到（见 §5） |
| 12 | TLS 与五项安全响应头 | 未执行 | — | 属 T4；本线仅验证 dev 实例无 `X-Powered-By`、`Server` 无版本号（ST-09-03） |
| 13 | 袋码模 31 校验位与四个测试向量 | ST-06-05 | 通过（8/8） | 四个基线向量通过格式校验；篡改校验位均 3001 |
| 14 | OWASP Dependency-Check；npm audit | 未执行 | — | 属 T5 |
| 15 | 密码 8~32 位含字母数字；BCrypt cost 10 | SUP-PWD-01~05 | 部分通过（5/5） | 弱口令（7 位、纯数字、纯字母、33 位）注册与改密均 3001；BCrypt cost 本线未验证（属 IT/UT） |

## 4 发现

严重度按总计划口径（高 / 中 / 低 / 建议）。未发现高危（可直接越权读写他人数据或提权）缺陷。

### D-SEC-01（中）匿名与无效令牌的拒绝审计归属到其他账号

- **修复后状态：已修复**。最终复测 159/159；ST-01-A25 与 ST-01-A55 均通过。并发脚本退出码 0：120 条匿名 1001 审计中 user_id 非空 0 条。
- **现象**：匿名（无令牌）请求被拒（1001）时，审计行的 `user_id` 与 `role` 为其他已登录账号（复现中为一个站管账号，日志例：`user_id=338, role=STATION_ADMIN, error_code=1001, request_uri=/api/v1/bags`）。第 5 轮矩阵中该格为 `POST /bags/stock-in` 的匿名拒绝，审计 `user_id=476`（证据 `evidence-key/ST-01-A25.json`）。
- **复现**：`node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent`（实例 8082，退出码 1 表示复现）。普通用户并发 40 次 `POST /api/v1/stations`（2001）后，并发 40 次匿名 `GET /api/v1/bags`（1001），共 3 轮；审计库中 120 条匿名 1001 记录全部 `user_id=524`（即发起 2001 的用户）。顺序交替 10 次时未复现（`--mode=sequential`，0/10），说明触发依赖工作线程复用。
- **期望**：SDS 7.6.3 "`user_id`、`role`：匿名或令牌无效时为空"；NFR-SEC-09 可追责。
- **实际**：匿名拒绝被记到前一个请求所在工作线程上残留的账号名下。
- **根因（代码推断，已由复现佐证）**：`AuthInterceptor.preHandle` 在第 4、5 步认证通过后即 `CurrentUser.set(auth.user())`（第 69 行），随后第 6 步（1006）、第 7 步（2001）、第 8 步（5001）可能抛出异常。`afterCompletion` 清理 ThreadLocal（第 90~92 行）在 preHandle 抛异常时不会执行（Spring 对未完成 preHandle 的拦截器不调用 afterCompletion，此为推断）。残留的 `CurrentUser` 在同一线程的后续匿名请求中被 `AuditService.recordRequest` 读取（`CurrentUser.get()`）。
- **影响**：审计归属错误，可能导致追责误指。未观察到权限提升：每个已认证请求都会重新 `set`，访问控制判定不依赖残留值。登录等匿名端点的审计归属未单独验证。
- **建议**：在 preHandle 入口或全部校验之前清理 `CurrentUser`，或在 `GlobalExceptionHandler` 写审计前以请求属性判定身份；补 IT 用例（匿名 1001 的审计 `user_id` 为空）。

### D-SEC-02（中）跨站袋与调拨的状态类操作先于数据权限校验

- **修复后状态：已修复**。最终复测 ST-02 为 17/17；原失败用例 ST-02-09、ST-02-13 均通过。
- **现象**：站管 A 对站 B 的 PENDING_IN 袋报修，返回 HTTP 409 / 4001（袋状态不允许），而非 2002；审计记录为 DENIED 4001（ST-02-09）。站管 A 对无关调拨单（B→C）出库、核收同一 PENDING_IN 袋，逐袋结果均为 4001 而非 2002（ST-02-13）。
- **对照（通过）**：同样的操作针对站 B 的 IDLE 袋时，返回 2002 且袋状态保持 IDLE（ST-02-16 调拨出库、ST-02-17 报修）。站管 A 对站 B 袋入库（ST-02-08）为逐袋 2002，袋状态不变。
- **期望**：基线 6 与 SDS 4.4"违反数据权限返回 2002，并写审计"；基线 7 的 2002 定义为"无数据权限（他人/他站数据）"。
- **实际**：状态校验先于数据权限校验。
- **影响**：站管可通过错误码探测他站袋的状态（PENDING_IN 与 IDLE 的差异可分辨）；审计中的拒绝原因与事实不符（4001 而非 2002）。本次未观察到袋状态被越权改变。
- **建议**：在 `BagStateMachine.fire` 或服务层入口之前执行站点范围校验；调拨出库与核收先校验源/目标站。

### D-SEC-03（低）参数类型转换错误的响应含 Java 类型全限定名并回显输入

- **修复后状态：已修复**。最终复测 ST-09 为 7/7，ST-09-07 扫描通过，未检出类名、SQL 或绝对路径。
- **现象**：`GET /api/v1/bags?status=' OR 1=1--` 返回 HTTP 400、`code: 3001`，`message` 为 `Failed to convert property value of type 'java.lang.String' to required type 'com.sems.statemachine.BagStatus' …`，并回显输入值。`stationId` 参数同样返回 `java.lang.Long`。
- **期望**：ST-09 与 SDS 9.5 的要求（响应不含堆栈、类名、SQL、绝对路径）。
- **实际**：响应不含堆栈与 SQL，但含类名与回显的输入值（ST-09-07 命中 `classNames`，覆盖 `GET /api/v1/users` 等列表端点的 400 响应）。
- **建议**：统一处理 `MethodArgumentTypeMismatchException`，返回固定文案（如"参数格式不正确"），不回显输入。

### D-SEC-04（建议）错误形态与 ADR-08 的映射

- **复测状态：text/plain 项已修复**。ST-09-01 通过；text/plain 请求现返回 HTTP 400 / code 3001。PATCH/TRACE 与路径遍历仍按 4xx 且无敏感泄露的既有断言验收；容器 HTML 错误页按既有口径接受。
- `Content-Type: text/plain` 的请求体返回 HTTP 500 / `code: 5000`。ADR-08 下 5000 与 500 自洽，且无堆栈；但语义上为客户端错误，415 或 3001 更合适。
- `PATCH /api/v1/users/me` 返回 HTTP 400 / `code: 3001`，而非 405。TRACE 返回 405 或 404。
- 路径遍历 `GET /api/v1/bags/..%2f..%2f...` 由容器返回 Tomcat 默认 HTML 400 页，非统一 JSON 响应；证据中未出现版本号字符串。
- **建议**：为 `HttpMediaTypeNotSupportedException`、`HttpRequestMethodNotSupportedException` 增加映射（需在基线第 7 章登记）；对容器层 400 统一为 JSON。

### D-SEC-05（低，非安全）调拨单号竞争

- **状态：设计限制**。单号计数器只支持单实例；本次 V2 未并行运行多个写库后端，也未复测该问题。
- 夹具在他线（T1/T3）同时建单时，`POST /api/v1/allocations` 一次返回 `code 3003`（"数据已存在"）。日志显示 `allocation_no` 的 `SELECT MAX + 1` 生成与唯一键冲突（`DuplicateKeyException` 映射为 3003）。夹具重试后成功。
- **建议**：调拨单号生成加序列或重试；记入 T3 的并发造数注意事项。

### 观察（未作缺陷）

- 匿名 1001 审计在顺序请求下全部正确记录（burst 30/30），因此不是丢失，而是归属错误（D-SEC-01）。
- ST-09-05（列表手机号）与 ST-09-06（非列表）全部通过：手机号在列表与其他响应中均已掩码。

## 5 偏差与未覆盖项

1. **经 Nginx 的 IP 伪造半边（ST-08）**：属 T4，本线未执行。
2. **"局域网直连"的地址**：ST-08-01 取本机第一个非回环 IPv4，为 `198.18.0.1`（基准测试网段，疑似虚拟或代理网卡，未核实）。测试证明 dev 实例在该地址可达并以真实源地址记审计，但不等同于物理局域网。
3. **Nginx 层限流（C-22、HTTP 429 无业务码）**：dev 实例无 Nginx，未执行，属 T4。
4. **ST-01 矩阵的匿名端点**：对已登录身份不断言 2001（基线"匿名"表示无需令牌，不声明已登录身份须被拒）。
5. **ST-01 的 `POST /auth/logout`**：三个已登录身份的 3 格由 ST-04-01~03 执行（这些操作会吊销令牌，不宜在矩阵中重复执行）。
6. **ST-07-01**：第 5 次错误口令的返回码按规格不唯一（1002 或 1003 均接受，记录值为 1002），锁定由第 6 次正确口令返回 1003 断言。
7. **ST-09-01 / ST-09-02 期望的修订**：第一轮（证据 `20261103-164517`）中，我以"4xx"作为期望，`text/plain` 返回 500 / 5000，`PATCH` 返回 400。依据 SDS 9.5（异常只返回 5000，无堆栈）与 ADR-08（HTTP 由码决定），将期望修订为"业务码与 HTTP 状态一致（3001→400，5000→500）且无泄露"，`PATCH` 修订为"4xx 且无泄露"。修订依据已记入 D-SEC-04，原始证据保留。
8. **ST-02-08、ST-02-13 的断言口径**：批量接口返回 HTTP 200 与信封（基线 6），逐袋结果在 `items[]`。第一轮我误断言了顶层 `code`，修正为逐袋断言（逐袋 2002 为严格要求，未放宽）。
9. **ST-05-14 的 orderBy 合法值**：修正为白名单格式 `createdAt,desc`（`SortWhitelist` 的可排序字段为 `createdAt`、`bagCode`、`useCount`）。第一轮的 `created_at desc` 是我的格式错误。
10. **ST-10-04**：删除了未出自任务书的"用户 B 连接不得断开"断言；保留"B 收不到 A 的订单事件与平台事件"与 A 的正对照。
11. **审计库跨线共享**：三个实例共用库 `sems`，`GET /audit-logs` 返回全库记录。拒绝审计改为按请求前的审计最大 id 标记统计，并以本账号 user_id 过滤；匿名拒绝只能按端点与码匹配（可能与其他线的同类记录混淆，但本轮未出现误判）。
12. **未触发 5000**：没有故障注入手段，未主动触发 5000；仅确认已出现的 5000 响应（text/plain 请求）不含堆栈。
13. **角色变更**：ST-04-07 测试了改绑站点后旧令牌失效，未单独测试角色字段的变更。
14. **未执行**：NFR-SEC-01 的密钥长度启动失败（UT）、NFR-SEC-15 的 BCrypt cost（IT/UT）、NFR-SEC-11/12（T4 部署核查）、NFR-SEC-14（T5）、审计队列满与 180 天保留（NFR-SEC-09 的部分）。
15. **开发调试轮次**（证据 `20261103-164517`、`20261103-170105`、`20261103-172004`、`20261103-172035`、`20261103-172131`、`20261103-173424` 之前）：失败均已定位为测试侧问题（如 path 前缀、批量信封、窗口串入、夹具登录与分配竞争），已修正。仅第 4、5 轮结果计入。

## 6 证据清单

| 类别 | 路径 |
| --- | --- |
| 修复后最终复测原始证据 | `tests/evidence/security/20261103-205028/`（159 用例 JSON、`summary.json`、`role-matrix-result.md`） |
| 修复前第 5 轮原始证据（历史） | `tests/evidence/security/20261103-174503/` |
| 修复前第 4 轮原始证据（历史） | `tests/evidence/security/20261103-173424/` |
| 精选汇总 | `文档/测试附件/2026-11-03/security/summary.json`（最终 159/159）、`summary-before-fix.json`（修复前第 5 轮）、`summary-run4.json`（修复前第 4 轮） |
| 角色矩阵逐格结果 | `role-matrix-result.md`（最终复测）、`role-matrix-result-before-fix.md`（首轮历史） |
| 最终关键用例与 D-SEC-01 并发复现 | `evidence-key/after-fix/`（A25/A55、ST-02-09/13、ST-09-01/07、SUP-AUD-01、SUP-DB-02、ST-10-05 与 concurrent 结果） |
| 关键用例证据 | `文档/测试附件/2026-11-03/security/evidence-key/`：ST-01-A25、ST-02-08、ST-02-09、ST-02-13、ST-02-16、ST-03-02、ST-05-14、ST-07-06、ST-08-01、ST-09-07、ST-10-05、SUP-DB-02 |
| 脚本 | `tests/api/security/run-security.mjs`、`tests/api/security/cases/{context,authz,session,input,abuse,exposure,realtime,supplement}.mjs`、`tests/api/security/role-matrix.json` |
| D-SEC-01 复现脚本 | `tests/api/security/repro/d-sec-01-anon-audit-owner.mjs`（`--mode=concurrent` 并发复现、`--mode=sequential` 顺序对照；由 T2 的两个临时脚本合并整理，主会话仅做语法检查，逻辑不变） |
| 首轮修复前本机日志（原缺陷诊断用；未复制到附件，不作为复测证据） | `tests/.local/backend-8082.log` |
