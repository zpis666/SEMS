# T5 基线构建与供应链检查（2026-11-03）

> 任务书：`开发计划/测试/T5-基线构建与供应链.md`；总计划：`开发计划/测试/00-总计划.md`。口径：基线第 12 章、SDS 12.8、SDS 9.9，SRS NFR-SEC-14。
> 所有数字均来自本页所列命令的实际输出。原始证据在 `tests/evidence/baseline/20261103-163039/`（gitignore，清单见 §6）。机器可读汇总见 `summary.json`，包覆盖表见 `coverage-by-package.md`。

**结论：部分通过。** 后端 `clean verify` 与前端 lint、test、build 各执行两次，全部通过且两次结果一致；单元 475、集成 110、总行覆盖 94.13%，statemachine 分支 100%。OWASP Dependency-Check 未完成（NVD 库下载过慢），改用 OSV.dev 完成依赖扫描：命中 7 条 CVSS≥9 公告，涉及 spring-webmvc、tomcat-embed-core、netty-handler 三个组件。多数公告在本项目配置下不触发，但 spring-webmvc 6.2.19 在 OSV 上无 6.x 修复版本，需主会话裁决（D-T5-01）。

## 最终修复构建（R1~R3，2026-11-03）

命令：在 `backend/` 执行 `.\mvnw.cmd -B "-Dsems.build.dir=target-fix" clean verify`。20:08:47（北京时间）结束，退出码 0，BUILD SUCCESS，所有覆盖率门禁通过，用时 1:30。

| 项 | 最终结果 |
| --- | --- |
| 单元测试 | 499，通过 499，失败/错误/跳过均 0 |
| 集成测试 | 125，通过 125，失败/错误/跳过均 0 |
| 总行覆盖 / 分支覆盖 | 94.67%（2857/3018）/ 80.56%（804/998） |
| `statemachine` 分支 | 100%（64/64） |
| 最终 jar SHA-256 | `870EAFC37D9F2B247826D39FBEAEECD8AC858C226992A484D47D252A2C4A2755` |

恢复会话后核对了原始日志 `tests/.local/fix-verify3.log`、`backend/target-fix/{surefire-reports,failsafe-reports}` 与 `site/jacoco/jacoco.xml`，未重复运行已成功的构建。已复制至 `backend/target-run/`，源、目标哈希一致。可入库摘要见 [final-build.json](final-build.json)。前端本轮未改动、未重跑；依赖复扫结果见 §7。

## 1 环境版本

| 项 | 版本 / 信息 |
| --- | --- |
| 日期 | 2026-11-03（本地时区 Asia/Shanghai） |
| 工作区 | `.claude/worktrees/test-regression`，分支 `test/v1.0.0-regression`，HEAD `279011d`。工作区另有其他线与主会话的未提交改动（如 `deploy/nginx/`、`jmeter.log`），本线未改动它们 |
| 操作系统 / Shell | Windows 11 Pro 10.0.26300；PowerShell 7 |
| 机器 | 16 逻辑处理器（AMD Ryzen 7 7735H），15.24 GiB 内存 |
| JDK | 21.0.11（`E:\tools-env\jdk-21.0.11+10`，JAVA_HOME） |
| 构建工具 | Maven 3.9.11（Wrapper）；Spring Boot 3.5.16；JaCoCo 0.8.13；Surefire / Failsafe 3.5.6 |
| 前端 | Node v24.16.0；npm 11.13.0；Vite 8.3.5；Vitest 5.0.5 |
| Docker | 29.8.2；Testcontainers 镜像 `mysql:8.0`、`redis:7`、`testcontainers/ryuk:0.12.0`（只记 tag，未采集服务端补丁版本） |
| 中间件 | 集成测试使用 Testcontainers 自起的临时容器，未使用 sems-v1 开发容器（sems-v1-mysql 8.0、sems-v1-redis 7 运行中，未触碰） |
| 被测实例 | 本线不启动实例。构建期间 8080（PID 25264）、8082（PID 33428）、8083（PID 45000，T3）保持运行，未停止、未重启 |
| 对结论的影响 | 与 T1~T4 并行执行，同机负载较高。耗时只用于同机比较（Maven Total time 02:10 与 01:52），不可跨机对比。16 线程 / 15 GB 与任务书一致，非 2C4G。覆盖率与测试计数不受机器规格影响 |

## 2 执行的命令与结果

| # | 命令（工作目录） | 退出码 | 输出摘要 |
| --- | --- | --- | --- |
| 1 | `.\mvnw.cmd -B "-Dsems.build.dir=target-baseline" clean verify`（backend） | 0 | BUILD SUCCESS；单元 475 / 失败 0 / 错误 0 / 跳过 0；集成 110 / 0 / 0 / 0；All coverage checks have been met；Total time 02:10 |
| 2 | 同上，第二次（clean 后重跑） | 0 | BUILD SUCCESS；结果与第一次逐项一致；Total time 01:52 |
| 3 | `npm ci`（frontend） | 0 | added 266 packages in 17s |
| 4 | `npm run lint`（两次） | 0 | check-style: 通过（扫描 128 个文件） |
| 5 | `npm run test`（两次） | 0 | Test Files 38 passed (38)；Tests 319 passed (319) |
| 6 | `npm run build`（第一次，写入 frontend\dist） | 0 | ✓ built in 1.12s；114 个文件 |
| 7 | `npx vite build --outDir tests\.local\dist-run2 --emptyOutDir`（第二次，不覆盖 frontend\dist） | 0 | ✓ built in 1.27s；与第一次 114 个文件的 SHA-256 逐个相同 |
| 8 | `npm audit --omit=dev --registry=https://registry.npmjs.org/` | 0 | found 0 vulnerabilities |
| 9 | `npm audit --audit-level=high --registry=https://registry.npmjs.org/`（含开发依赖） | 0 | moderate 11、high 0、critical 0（audit-level=high 只在 high 及以上失败，故退出 0） |
| 10 | `npm audit --json --registry=...`（含开发依赖，取明细） | 1 | total 11，全部 moderate（退出 1 表示存在漏洞条目） |
| 11 | `npm audit --omit=dev --json --registry=...` | 0 | total 0 |
| 12 | `.\mvnw.cmd -B -Psecurity "-Dsems.build.dir=target-baseline" org.owasp:dependency-check-maven:12.1.0:check`（backend，改用 check 目标，见 §5） | 已中止 | NVD 库 10,000/418,214 后停滞，约 12 分钟后人工中止；无漏洞结论 |
| 13 | `node tests\supply-chain\osv-scan.mjs`（默认参数，第一次） | 1 | deps=102；vulnerable_deps=8；unique_vuln_ids=22；max_cvss_v3=9.8；gate(CVSS≥9) hits=7 |
| 14 | `node tests\supply-chain\osv-scan.mjs --out <证据目录>\osv\osv-scan-run2.json`（第二次） | 1 | 与第一次逐项相同（gate 命中列表一致） |
| 15 | `.\mvnw.cmd -B -q dependency:list -DincludeScope=runtime -DoutputFile=...` | 0 | 102 个运行时依赖坐标 |
| 16 | `.\mvnw.cmd -B -q dependency:tree -DoutputType=text -DoutputFile=...` | 0 | 149 行依赖树，用于判断漏洞依赖的引入路径 |
| 17 | `npm ls vite vitest --depth=0`（frontend） | 0 | vite 8.3.5；vitest 5.0.5 |
| 18 | `git ls-files` 产物模式检查（node_modules、target*、dist、.env、*.jar 等） | — | 被跟踪文件 638；命中仅 `deploy/docker/.env.example`（占位模板，口令字段为空） |
| 19 | `pom.xml` 版本范围检查（`<version>` 含 `[`、`(`、LATEST、RELEASE） | — | 0 命中 |
| 20 | 证据泄漏扫描（`deploy/docker/.env` 的值、`Bearer ey`、未掩码 password；只输出计数） | — | 319 个文件；`.env` 值命中 0；Bearer 0；未掩码 password 0 |
| 21 | `git checkout -- 文档/openapi.json`（还原构建副作用，见 §5） | 0 | 该文件恢复为 HEAD |

## 3 用例结果（基线检查项，非 SDS 用例编号）

| 编号 | 检查项 | 结果 | 依据 |
| --- | --- | --- | --- |
| B-01 | 后端单元测试 | 通过（两次） | 475 / 475，0 失败、0 错误、0 跳过；与 CLAUDE.md 2026-11-01 记载一致 |
| B-02 | 后端集成测试 | 通过（两次） | 110 / 110，0 失败、0 错误、0 跳过；与 CLAUDE.md 一致 |
| B-03 | JaCoCo 门禁 | 通过（两次） | BUNDLE 行 94.13%（2807/2982），分支 79.84%；`statemachine` 分支 100%（64/64），行 98.8%；`module.order` 行 90.16%、`module.recycle` 91.35%、`stock` 88.89%、`security` 98.01%，均 ≥70% |
| B-04 | 前端 lint | 通过（两次） | eslint 与 check-style，128 个文件 |
| B-05 | 前端 Vitest | 通过（两次） | 38 文件 / 319 用例，与 2026-11-02 相同 |
| B-06 | 前端构建 | 通过（两次） | 114 个文件，总计 2,463,978 字节（2.35 MiB）；两次逐文件 SHA-256 一致 |
| B-07 | 前端生产依赖审计 | 通过 | `npm audit --omit=dev`：0 个漏洞 |
| B-08 | 前端全依赖审计 | 发现（见 D-T5-06） | 11 个 moderate，0 high，0 critical，全部为开发依赖 |
| B-09 | 后端依赖扫描（OWASP Dependency-Check，门槛 CVSS≥9） | 未完成 | NVD 库未下载完成，见 §5 偏差 1 |
| B-10 | 后端依赖扫描（OSV.dev 备选） | 完成：7 条 CVSS≥9（退出码 1） | 两次一致；102 个运行时坐标中 8 个有公告，共 22 个 ID，见 §4 |
| B-11 | 其他检查（产物、版本范围、lock 同步、证据泄漏） | 通过 | 0 个跟踪的构建产物；pom 无版本范围；`npm ci` 成功即 package.json 与 lock 同步；证据 319 个文件无 `.env` 值、无 Bearer、无未掩码 password |

## 4 发现

**未发现**：测试失败、覆盖率门禁不达标、被跟踪的构建产物或密钥、pom 版本范围、package.json 与 lock 不同步。

以下为依赖漏洞（OSV 命中，逐条判断）。严重度按本项目实际暴露评定；组件自身 CVSS 9.8 的条目未直接定为"高"，理由见各条。判断依据为代码与依赖树检索（`backend/src/main`、`application*.yml`、`dependency:tree`），未做运行时验证；"待确认"表示需读公告正文或做专门验证。

### D-T5-01 中：spring-webmvc 6.2.19 两条 CRITICAL（CVSS 9.8）
- 公告：GHSA-j9f9-w8pj-32f8（SSE 片段渲染时流损坏）、GHSA-pc63-qcmh-9cmg（XsltView 路径限制）。
- 触发判断：不触发。代码中无 `SseEmitter`、`ResponseBodyEmitter`（实时推送走 WebSocket `/ws`；`StreamingResponseBody` 仅用于批量二维码 ZIP，不是 SSE），无 `XsltView`。
- 修复：OSV 对这两条公告只列出 7.0.9（Spring Framework 7.x 线），6.2.x 无对应修复记录。与 CLAUDE.md 约束（Spring Boot 3.5.x，不用 4.x）冲突。
- 复现：`node tests\supply-chain\osv-scan.mjs`，查看 `osv-scan.json` 中 `org.springframework:spring-webmvc:6.2.19`。
- 期望：SDS 9.9 对依赖 CVSS≥9 的门槛要求失败。若 `-Psecurity` 门禁执行，按 OSV 数据该构建会失败（OWASP 数据源可能不同，待 OWASP 完成后确认）。
- 建议：**待主会话裁决**。(a) 接受风险并在基线第 13 章登记；(b) 等待 Spring Boot 3.5.x 发布含 6.2.x 修复的版本；(c) 调整技术栈（需偏离登记）。

### D-T5-02 中：tomcat-embed-core 10.1.55 四条 CRITICAL
- 公告：GHSA-9xv2-5v5q-p794（DIGEST 认证重放绕过，9.8）、GHSA-f525-44xv-f2qj（HTTP/2 无 authority 绕过 SNI 校验，9.8）、GHSA-gcx9-497g-6cp6（访问控制，9.1）、GHSA-h3x4-894j-xpx5（FORM 认证授权错误，9.1）。
- 触发判断：DIGEST、FORM 认证未配置（无 `login-config`、`security-constraint`，鉴权由 `AuthInterceptor` 完成）。HTTP/2 未启用，Tomcat 不配置 TLS（`application-prod.yml` 绑定 127.0.0.1，TLS 由 Nginx 终止），故前两条不触发。GHSA-gcx9 公告摘要不足以判定触发条件，**待确认**。
- 修复：OSV 记录 10.1.58 / 10.1.59 修复。
- 严重度：中（组件版本漏洞，当前配置下大多数触发条件不成立）。
- 建议：升级到 10.1.59 以上（经 Spring Boot 依赖管理覆盖 Tomcat 版本，需回归；覆盖方式**待主会话确认**）。

### D-T5-03 中：jackson-databind 2.21.4（HIGH 3、MEDIUM 6）与 jackson-core 2.21.4（HIGH 2）
- 攻击面：所有 JSON 请求体与 WebSocket 文本消息都经 Jackson 解析，属不可信输入。`SemsWebSocketHandler` 以 `readTree` 解析客户端载荷。
- 逐条判断：
  - GHSA-p6pp-m3f8-5c89（jackson-core，`NumberInput.PATTERN_FLOAT` ReDoS，HIGH 7.5）：字符串转数字的强制转换路径默认开启，可能被请求体触达。**可能影响，待确认**（需确认触发串形态；配置中未显式设置请求体大小上限）。
  - GHSA-7hhh-6rmp-j9qf（jackson-core，`_reportInvalidToken` 无界增长，HIGH 7.5）：公告指向 `UTF8DataInputJsonParser`（DataInput 输入源）；本项目经 Spring MVC、WebSocket 的字符串或流输入。**大概率不触发，待确认**。
  - GHSA-cxp5-3px4-pw24（前向引用，HIGH）、GHSA-wv8q-qhhj-9h54（未知原始类型 ID 保留，HIGH）、GHSA-q4xh-88c3-wmh7（Duration / XMLGregorianCalendar，HIGH）、GHSA-5gvw-p9qm-jgwh 与 GHSA-mhm7-754m-9p8w（`@JsonView` 绕过，MEDIUM）、GHSA-5jmj-h7xm-6q6v（`@JsonIgnoreProperties` 大小写绕过，MEDIUM）、GHSA-gx83-3vf8-gh7j（多态校验器 denylist，MEDIUM）、GHSA-vvgp-rfg2-7rr6（InetAddress 反序列化，MEDIUM）、GHSA-wjgm-6hv5-3cvf（Path 反序列化，MEDIUM）：代码中未使用 `@JsonIdentityInfo`、`@JsonView`、`@JsonUnwrapped`、`@JsonIgnoreProperties`、多态类型（`@JsonTypeInfo`、默认类型）、`XMLGregorianCalendar`、`InetAddress`、`java.nio.file.Path` 作为输入类型，**不触发**（代码检索）。
- 修复：2.21.7（或 2.22.3），同一 2.21 线内可达。
- 复现：`node tests\supply-chain\osv-scan.mjs`，查看 `osv-scan.json` 中 jackson-databind、jackson-core 条目。
- 建议：升级到 2.21.7 以上（同上，经依赖管理覆盖，需回归）；并确认请求体大小上限（待确认）。

### D-T5-04 低：netty-handler 4.1.135（CRITICAL 1、MEDIUM 1）与 netty-codec 4.1.135（HIGH 1）
- 公告：GHSA-c4c3-7fpv-j4q5（SNI 路由绕过，CRITICAL；OSV 未提供 CVSS 向量，严重度取自 `database_specific`）、GHSA-fccg-mwvh-qqg4（ClientHello 重组，MEDIUM）、GHSA-558v-64gr-wgg4（Bzip2Decoder 无限循环，HIGH）。
- 引入路径：`spring-boot-starter-data-redis` → `lettuce-core`（Redis 客户端）。`backend/src/main` 未 import `io.netty`，未用 `SslContext`、Bzip2；Redis 连接未配置 TLS。**不触发**。
- 修复：4.1.137.Final（handler）、4.1.136.Final（codec）。
- 严重度低：Netty 仅作为 Redis 客户端使用，不构成服务端 SNI 路由面。

### D-T5-05 低：log4j-api 2.24.3（MEDIUM）、commons-lang3 3.17.0（MEDIUM）
- log4j-api：依赖树仅有 `log4j-to-slf4j → log4j-api`，无 `log4j-core`；运行时日志实现为 Logback，代码中无 log4j 引用。**不触发**。修复版本 2.25.5 / 2.26.1。
- commons-lang3：经 `springdoc-openapi-starter-common` 引入，代码未直接使用；生产配置关闭 springdoc（`application-prod.yml` 中 `springdoc.api-docs`、`swagger-ui` 均为 false）。**不触发**。修复版本 3.18.0。

### D-T5-06 低：前端开发依赖 npm audit moderate 11 项
- 根公告 2 条：GHSA-g3hv-75wg-m249（minimatch，`<11.0.1`，globparts 放大 DoS）；GHSA-3g3m-2fjr-6pw4（glob，`>=9.0.0 <=14.0.1`，AbortSignal 取消绕过）。
- 安装版本与引入路径（`npm ls`）：minimatch 10.2.6 ← editorconfig 3.0.2、glob 13.0.6 ← js-beautify 2.0.3 ← @vue/test-utils 2.5.1（直接开发依赖）；minimatch 3.1.5 ← eslint 9.39.4（直接开发依赖）、@eslint/config-array、@eslint/eslintrc。
- 进入生产包：否（`npm audit --omit=dev` 为 0，生产依赖清单不含上述包）。
- 修复：npm 给出的 fixAvailable 为破坏性降级（eslint@4.0.0、@vue/test-utils@2.4.11、eslint-plugin-vue@4.7.1），**不执行**。按审计范围推断：minimatch 需 ≥11.0.1，glob 需 >14.0.1（待对照公告确认）。eslint 9 锁定 minimatch 3.x，需升级 eslint 主版本才能消除该条目，**待主会话裁决**。

### 建议（非缺陷）
- 建议-1：构建日志出现 "Mockito is currently self-attaching..."，JDK 未来版本将失效；建议在 `backend/pom.xml` 显式声明 Mockito javaagent。
- 建议-2：`OpenApiContractIT` 每次构建都会改写 `文档/openapi.json`，其中 server url 含随机端口，产生无意义 diff。本次已还原。建议固定端口或让测试只校验不写入（由主会话决定）。
- 建议-3：CLAUDE.md 中 `.\mvnw.cmd -Psecurity verify` 会连带执行全部测试（本次整套约 2 分钟），可在文档中注明。

## 5 偏差与未覆盖项

1. **OWASP Dependency-Check 未完成（B-09）**。无 NVD API Key，首次下载 418,214 条记录，10,000 条后于 16:38:46 停滞。16:31:56 启动，16:44:20 人工中止（运行约 12 分钟，未到任务书 25 分钟上限）。中止依据：前 10,000 条约耗时 7 分钟，按此速率全量需数小时；此后约 5.5 分钟无进展。中止后已结束 java 与 cmd 包装进程，核对无残留。替代方案：OSV.dev（任务书第 4 条）。
2. **命令偏差**：未执行任务书的 `-Psecurity ... verify -DskipTests=false`，改为直接调用 `dependency-check-maven:12.1.0:check`（同一插件版本、同一 `failBuildOnCVSS=9` 门槛）。原因：`security` profile 将 check 绑定到 verify，verify 会重跑整套测试，且与主构建共用输出目录。
3. **OSV 扫描范围**：仅 Maven 的 compile、runtime 范围（102 个坐标，不含 test，因 test 不随应用发布）；前端 npm 由 npm audit 覆盖。严重度：有 CVSS v3 向量时由脚本按规范公式计算；无向量时取 `database_specific.severity`（GHSA-c4c3 属此情况）。
4. **影响判断为静态判断**：依据代码与依赖树检索，未做运行时验证，也未做利用验证。"待确认"项需读公告正文后复核。
5. **npm audit 修复建议未执行**（破坏性降级）。npm audit 使用官方源 `registry.npmjs.org`；`frontend/.npmrc` 未改动。
6. **构建副作用**：`OpenApiContractIT` 改写 `文档/openapi.json`（见建议-2），本次已 `git checkout` 还原。主会话若再次构建会再次改写，收尾提交前需注意。
7. **frontend/dist** 被本次 `npm run build` 重建，内容与第二次构建逐文件一致。
8. **Testcontainers 镜像**只记录 tag，未采集服务端补丁版本。
9. **未执行** `npm run e2e`（按任务书）；未访问 8080、8082、8083 实例。
10. **backend/target-baseline**（gitignore）保留，由主会话收尾清理。第二次构建覆盖了第一次的输出，第一次的报告已先复制到证据目录 `backend-run1/`。
11. 本线无 UI，不产生截图。

## 6 证据清单

原始证据根目录 `tests/evidence/baseline/20261103-163039/`（gitignore）：

- `backend-run1/`、`backend-run2/`：`maven.log`、`maven.exit`、`surefire-reports/`（单元，35 套件）、`failsafe-reports/`（集成，36 套件）、`jacoco/jacoco.xml`、`jacoco/jacoco.csv`
- `frontend-run1/`：`t5-fe-ci.log`、`t5-fe-lint.log`、`t5-fe-test.log`、`t5-fe-build.log`、`t5-fe-chain.exit`
- `frontend-run2/`：`lint.log`、`test.log`、`build.log`、`chain.exit`
- `audit/`：`t5-fe-audit-prod.log`、`t5-fe-audit-high-all.log`、`t5-fe-audit-all.json`、`t5-fe-audit-prod.json`、`t5-fe-audit.exit`
- `osv/`：`osv-scan-run1.json`、`osv-scan-run2.json`、`osv-run2.log`、`t5-deps-runtime.txt`、`t5-deps-tree.txt`
- `owasp/`：`t5-owasp-check.log`（部分，已中止）、`t5-owasp-check.exit`

脚本：`tests/supply-chain/osv-scan.mjs`（新增，未入库）。

精选结果（本目录）：`README.md`、`summary.json`、`coverage-by-package.md`、`osv-scan.json`（即 `osv-scan-run1.json`）。

## 7 修复后复扫（2026-11-03，主会话追加）

针对 D-T5-02~04，`backend/pom.xml` 覆盖了 Spring Boot 3.5.16 管理的版本：Tomcat 10.1.55→10.1.59、Jackson 2.21.4→2.21.7、Netty 4.1.135→4.1.137（均为同一次版本线内的补丁升级）。覆盖后 `clean verify` 通过（单元 478、集成 124，总行覆盖 94.64%，见 `文档/测试报告.md` 第 5 章）。

复扫命令：`.\mvnw.cmd -B -q dependency:list -DincludeScope=runtime -DoutputFile=<文件>`（backend）与 `node tests\supply-chain\osv-scan.mjs --deps <文件> --out <json>`，结果为同目录 `osv-scan-after-fix.json`（扫描退出码 1 是门槛 CVSS≥9 仍有命中，见下）。

| 项 | 修复前（§4） | 修复后 |
| --- | --- | --- |
| 运行时依赖坐标 | 102 | 102 |
| 有公告的依赖 | 8 | 3 |
| 公告 ID | 22 | 4 |
| CRITICAL / HIGH / MEDIUM | 7 / 6 / 9 | 2 / 0 / 2 |
| CVSS ≥ 9 命中 | 7（spring-webmvc 2、tomcat-embed-core 4、netty-handler 1） | 2（仅 spring-webmvc 6.2.19） |

剩余项：

- spring-webmvc 6.2.19 的两条 CRITICAL（GHSA-j9f9-w8pj-32f8 SSE 片段渲染、GHSA-pc63-qcmh-9cmg XsltView）：OSV 只列出 7.0.9 为修复版本，镜像上 6.2.x 最新即 6.2.19；本系统不使用相关功能；已在基线 rc.6 第 13 章与 SDS 9.11 登记接受，待 Spring Boot 3.5.x 发布含修复的版本后升级。
- log4j-api 2.24.3（GHSA-qv9r-c865-cp47，MEDIUM）与 commons-lang3 3.17.0（GHSA-j288-q9x7-2f5v，MEDIUM 6.5）：不触发（依赖树中无 log4j-core，代码无 MapMessage 用法；commons-lang3 仅经 springdoc 引入且生产关闭 springdoc），随 Spring Boot 补丁升级处理。

此为静态判断，未做运行时利用验证。
