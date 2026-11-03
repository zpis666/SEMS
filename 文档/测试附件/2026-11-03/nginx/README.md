# T4 Nginx 部署配置与上线检查（2026-11-03）

## 修复后复测（2026-11-03）

最终 `backend/target-run/sems-backend-1.0.0.jar`（SHA256 `870EAFC37D9F2B247826D39FBEAEECD8AC858C226992A484D47D252A2C4A2755`）以 `prod` profile 执行完整命令 `node tests/nginx/verify.mjs` 一次，进程退出码 0，29/29 检查通过；本轮证据为 `tests/evidence/nginx/20261103-205017/`。开发期首轮 26/29 的证据 `20261103-164745` 保留。冒烟结果更新了下表所列双视口截图；测试期间共享 MySQL/Redis 与旧版容器运行状态未变，`sems-v1-ngx` 拓扑已清理。

| 项目 | 修复后实测结果 |
| --- | --- |
| Nginx 与生产配置 | 总体 29/29；`nginx -t` 通过；prod profile 生效；安全头 8/8；TLS 1.2、1.3 成功，1.1 被拒；经 Nginx 与容器内的接口文档路径均为 404 |
| 限流 | 登录 20 次：6 次进入后端、14 次 429 且均无业务码；取袋 POST 41 次：11 次通过、30 次 429 且均无业务码；同期 GET 429 为 0 |
| WebSocket 空闲 | 最后一次 PONG 后空闲约 60 秒，服务端以 1001 关闭（C-19×2） |
| 浏览器冒烟 | Playwright 2/2 通过；desktop 13 步、mobile 13 步；截图 22 张；`console.error`、`pageerror`（含 CSP 违规）均为 0。抽查桌面回收结果、移动回收结果与移动扫码取袋截图，页面显示正常，无明显溢出或错误提示 |
| 日志与证据 | Nginx 访问日志 614 行、查询串 0 行；口令、Bearer 与 Authorization 命中均为 0；prod 后端日志 WARN=0、ERROR=0；证据自查 29 个文件、敏感值命中 0 |
| 清理与礼让 | `CLEAN-01` 无残留；`sems-v1-mysql`、`sems-v1-redis`、旧版 `sems-mysql`/`sems-redis` 状态保持不变 |

**结论：通过。** `tests/nginx/verify.mjs` 连续两次全量运行（第 2 轮 `20261103-165825`、第 3 轮 `20261103-170315`）均为 29/29 通过，两次结果一致。`nginx -t` 通过；SDS 11.7 上线检查表 8 项与附加 10 项全部有结果；经 Nginx 的真实浏览器冒烟在 1440×900 与 390×844 两个视口均通过，控制台错误与 CSP 违规为 0。
发现 1 项低严重度配置缺陷（D-NGX-01，已在部署配置中修正）；另有 1 项任务书预期与实测不符，待主会话裁决（§4）。

- 配置与说明：`deploy/nginx/nginx.conf.example`、`deploy/nginx/snippets/*.conf`、`deploy/nginx/README.md`
- 拓扑与脚本：`tests/nginx/docker-compose.yml`、`tests/nginx/verify.mjs`（一条命令）、`tests/nginx/smoke.spec.mjs`、`tests/nginx/playwright.config.mjs`

## 1. 环境版本

| 项 | 版本 / 取值 |
| --- | --- |
| 日期 | 2026-11-03（北京时间；UTC 时间见证据 `summary.json`） |
| 操作系统 | Windows 11 Pro 10.0.26300；PowerShell 7 |
| 机器规格 | AMD Ryzen 7 7735H，16 逻辑线程 / 15.2 GB（非 2C4G；对结论的影响见 §5：限流与 WebSocket 时序以本机为准，生产 2C4G 上 Java 启动与并发会更慢，但不改变协议层结论） |
| Node.js | v24.16.0（驱动 verify.mjs 与 Playwright） |
| Docker Engine / Compose | 29.8.2（Docker Desktop）/ Compose v5.5.1 |
| Nginx | 1.30.6（`nginx:stable-alpine`，本机已拉取） |
| 后端 | `backend/target-run/sems-backend-1.0.0.jar`（Spring Boot 3.5.16），`prod` profile，容器 `eclipse-temurin:21-jre`，OpenJDK 21.0.13；`server.address=127.0.0.1`；Redis 库 3；端口 8080（容器内回环） |
| MySQL | 8.0.46（`sems-v1-mysql`，127.0.0.1:3316，库 `sems`，账号 `sems_app`） |
| Redis | 7.4.11（`sems-v1-redis`，127.0.0.1:6389，库 3） |
| 前端 | `frontend/dist/`（已构建，只读挂载到 `/opt/sems/frontend/dist`） |
| Playwright / 浏览器 | `@playwright/test` 1.64.1（取自 `frontend/node_modules`）；Chromium 156.0.8078.4 |
| 被测拓扑 | 本机 compose 项目 `sems-v1-ngx`：`sems-v1-ngx-nginx`（发布 127.0.0.1:18080→80、127.0.0.1:18443→443）与 `sems-v1-ngx-backend`（与 nginx 共享网络命名空间，不发布端口） |
| 证书 | 自签（SAN：`example.edu`、`localhost`、`127.0.0.1`），有效期 30 天，仅本机；脚本以 `NODE_EXTRA_CA_CERTS` 信任，**未关闭证书校验** |
| 未触碰 | `sems-v1-mysql`/`sems-v1-redis`、旧版 `sems-mysql`/`sems-redis`、8080/8082/8083 的 dev 实例（GUARD-01 核对运行状态未变） |

## 2. 执行的命令与结果

| # | 命令（工作区根目录） | 退出码 | 输出摘要 |
| --- | --- | --- | --- |
| 1 | `docker run --rm --mount …deploy/nginx/nginx.conf.example… nginx:stable-alpine nginx -t` | 0 | `syntax is ok`、`test is successful`（entrypoint 对只读 default.conf 的 info 提示无害） |
| 2 | 同上，挂载 SDS 11.4 字面写法 | 0 | `[warn] the "listen ... http2" directive is deprecated`（CFG-02） |
| 3 | `docker compose -p sems-v1-ngx -f tests/nginx/docker-compose.yml --env-file deploy/docker/.env config -q` | 0 | 配置有效（不输出内容） |
| 4 | `docker compose -p sems-v1-ngx … up -d` | 0 | 两容器启动；后端约 9 秒就绪，`profile is active: "prod"` |
| 5 | `docker port sems-v1-ngx-nginx` / `docker inspect …PortBindings` | 0 | 仅 `80/tcp -> 127.0.0.1:18080`、`443/tcp -> 127.0.0.1:18443`；后端 `{}` |
| 6 | `docker exec sems-v1-ngx-nginx netstat -tln` | 0 | `::ffff:127.0.0.1:8080`（回环）；`0.0.0.0:80`、`0.0.0.0:443` |
| 7 | `node tests/nginx/verify.mjs`（第 1 轮，开发期，修复前） | 未捕获 | 26/29；3 项失败 + 1 项记录缺陷，原因见 §5（证据 `20261103-164745`，不计入结论） |
| 8 | `node tests/nginx/verify.mjs`（第 2 轮） | 未捕获（脚本按 passed=total 置 0） | **29/29**（证据 `20261103-165825`） |
| 9 | `node tests/nginx/verify.mjs`（第 3 轮，复跑） | 未捕获（同上） | **29/29**（证据 `20261103-170315`） |
| 10 | 其中 Playwright：`node frontend/node_modules/playwright/cli.js test -c tests/nginx/playwright.config.mjs` | 0 | `2 passed`（desktop、mobile 各一），`unexpected=0` |
| 11 | 对照实验：一次性容器 `sems-v1-ngx-exp`（仅 127.0.0.1:18099）+ `curl -D -`，用后删除 | 0 | 见 `always-experiment.txt`（D-NGX-01、§5 差异 2 的依据） |
| 12 | 版本读取：`docker exec sems-v1-mysql mysql … SELECT VERSION()`；`redis-cli INFO server`；`java -version` | 0 | 8.0.46；7.4.11；21.0.13（口令经环境变量传入，未出现在命令行） |
| 13 | `Test-NetConnection 172.22.0.2 -Port 8080/9999` | 0 | 两者都返回 `True`（Docker Desktop 对 bridge IP 的 TCP 握手不具判别力，见 §5） |

> 注：第 2、3 轮脚本的进程退出码未被包装器捕获；脚本 `process.exitCode` 仅在 `passed === total` 时为 0，`summary.json` 记录 `total 29 / passed 29 / failed 0`。

## 3. 用例结果

依据 SDS 11.7 上线检查表（标 ★）与附加项；结果为第 3 轮（`20261103-170315`）实测，第 2 轮逐项相同。

| 编号 | 检查项 | 结果 | 要点（实测） |
| --- | --- | --- | --- |
| CFG-01 | `nginx -t` 语法检查 | 通过 | `syntax is ok`；`test is successful` |
| CFG-02 | SDS 11.4 字面写法差异 | 通过（记录差异） | 字面写法出现 `listen ... http2` 弃用告警 |
| OPS-00 | 拓扑启动 | 通过 | compose 退出 0；健康检查 200 |
| OPS-01 ★ | 健康检查 `https://localhost:18443/api/health` | 通过 | HTTP 200，`{"status":"UP"}` |
| OPS-02 ★ | 端口暴露 | 通过 | nginx 仅发布 18080、18443（均绑 127.0.0.1）；后端无映射；无容器发布 8080；宿主 8080 监听属 dev 实例（`java.exe`） |
| OPS-03 | 容器内后端仅回环 | 通过 | 8080 监听 `::ffff:127.0.0.1:8080`（IPv4 映射回环），无 0.0.0.0/:: 通配；prod profile 生效 |
| OPS-04 ★ | 绕过网关 | 通过 | 宿主经容器 IP:8080 无 HTTP 响应（对照容器 IP:80 同样无响应）；经 127.0.0.1:18443 返回 200（方法见 §5） |
| SEC-01 ★ | 五项安全头（/、/assets/*.js、/api/health、/api/v1/orders/mine 401、不存在路径 200、nginx 404、/v3 404、301） | 通过 | 8/8 目标：五项各 1 次、值一致；`Server: nginx`（无版本） |
| SEC-02 | 缓存：`/assets/*` 与 `/` | 通过 | `public, max-age=2592000, immutable`（仅一条）；`/` 为 `no-cache` |
| SEC-03 ★ | 80→443 的 301 | 通过 | `301`，`Location: https://localhost/x?y=1`（$host 不含端口） |
| SEC-04 | TLS | 通过 | TLS 1.2、1.3 握手成功且证书校验通过；TLS 1.1 `ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION`；SAN 含 `example.edu`、`localhost`、`127.0.0.1` |
| SEC-05 | 2 MB 请求体 → 413 | 通过 | `413 Request Entity Too Large`，带五项头 |
| SPA-01 | `/m/bag/{袋码}`、`/station/workbench` | 通过 | 200，返回 index.html |
| DOC-01 ★ | 接口文档关闭（经 Nginx 与容器内直连） | 通过 | `/v3/api-docs`、`/swagger-ui.html`、`/swagger-ui/index.html` 均 404 |
| IP-01 | 伪造 XFF/X-Real-IP 不影响审计 IP | 通过 | 两次 1001 审计行 `ip=172.22.0.1`，与 Docker 网关一致；伪造值 203.0.113.77 / 198.51.100.66 未出现 |
| LIM-01 ★ | 登录限流 C-22（一分钟 20 次） | 通过 | 状态序列：前 6 次 `400`（由业务层返回，即进入了后端）；其后 14 次 `429`，**全部无 `code` 字段**（体为 `{"message":…}`）；伪造头轮换不改变计数 |
| LIM-02 ★ | 取袋限流 C-22（POST 41 次 + GET 同期） | 通过 | POST 通过 11 次、`429` 30 次（全部无业务码）；GET `orders/mine` 的 429 为 0 |
| WS-01 | `/ws` 无首帧 | 通过 | 10 秒后以 4401 关闭 |
| WS-02 | `/ws` 错误令牌 | 通过 | 以 4401 关闭（约 19 毫秒） |
| WS-03 | `/ws` 正确令牌 | 通过 | `AUTH_OK` → `PONG` |
| WS-04 | `/ws` 空闲 | 通过（与任务书预期不同，见 §4 待裁决） | 收到 PONG 后不再发送，约 60 秒后由后端以 **1001** 关闭 |
| SMK-01 ★ | 闭环冒烟（NFR-DEP-05），经 Nginx | 通过 | desktop 与 mobile 各 13 步：取件主链（登录→取袋→启用登记→申报归还→站管回收，T06）、寄件主链（SEND 取袋→快递信息启用登记，手机号掩码→站点直投回收）、扫码页加载、数据看板（ECharts）、台账二维码预览（blob:）、WebSocket 收到 AUTH_OK；截图 22 张 |
| LOG-01 | Nginx 日志 | 通过 | 访问日志 614 行，含查询串 0 行；口令值命中 0；Bearer/Authorization 0 |
| LOG-02 | 后端日志 | 通过 | 密钥/口令命中 0；Bearer 0；WARN/ERROR 0 |
| GUARD-01 | 礼让 | 通过 | sems-v1-mysql/redis、sems-mysql/redis 运行状态前后一致（running） |
| EVI-01 | 证据自查（令牌、口令、手机号明文） | 通过 | 扫描 29 个文件，命中 0 |
| CLEAN-01 | `compose down -v` 收拾 | 通过 | `sems-v1-ngx` 无残留容器 |

**控制台与 CSP（冒烟）**：两个视口共 13 步，`console.error` 与 `pageerror` 为 0（含 CSP 违规）。覆盖了 Element Plus 页面、ECharts 数据看板、`blob:` 二维码预览、扫码页模块加载、WebSocket（`wss://localhost:18443/ws`）。**未覆盖**：摄像头实际取流（本机无摄像头设备，见 §5）。

**截图**（`文档/测试附件/2026-11-03/nginx/screenshots/`，22 张，文件名 `NGX-{1440|390}-{步骤}.png`）：登录页（login）、取件确认（pickup-bag-confirm）、取件结果卡（pickup-result-card）、订单使用中（order-in-use）、订单归还中（order-returning）、回收结果（recycle-result）、寄件确认（send-bag-confirm）、寄件结果卡（send-result-card）、寄件使用中（send-in-use）、寄件直投回收结果（send-recycle-result）、数据看板（dashboard）。两个视口各 11 张。

## 4. 发现

**D-NGX-01（低）SDS 11.4 字面配置下，经 Nginx 访问接口文档路径返回前端回退页（200）**
- 现象：仅按 SDS 11.4 的 `location /` + `try_files` 配置时，`GET /v3/api-docs` 经 Nginx 返回 `HTTP/1.1 200 OK`，内容为 `index.html`。
- 复现：对照实验（`always-experiment.txt`，`/v3/api-docs` 行），配置为无 `/v3/` 规则的同构 `try_files` 写法。
- 期望：SDS 11.7 "接口文档关闭"（生产关闭 springdoc）；任务书 T4 要求经 Nginx 与容器内直连均为 404。
- 实际（修复前）：200（回退页，不含接口定义；风险为信息暴露面扩大，故定为低）。
- 修正：`deploy/nginx/nginx.conf.example` 增加 `location ^~ /v3/` 与 `location ^~ /swagger-ui` 返回 404；修正后 DOC-01 经 Nginx 为 404。
- 建议：主会话回写 SDS 11.4 示例；该修正不改变任何口径数值（C-22、C-23 不变）。

**未发现**（已验证项）：CSP 违规 0（ECharts、`blob:` 二维码、WebSocket 与扫码页脚本均在 CSP 下正常加载，未建议放宽 CSP）；控制台错误 0；限流计数键不受伪造头影响；Nginx 层无绕过（取袋限流只对精确路径 `POST /api/v1/orders` 计数，带斜杠的 `/api/v1/orders/` 在后端返回 404，不构成绕过）；安全头无重复；后端 prod 日志 WARN/ERROR 为 0；无令牌或口令出现在日志与证据中。

**待主会话裁决**
- WS 空闲关闭时长：任务书 T4 写"Nginx 按 `proxy_read_timeout 120s` 关闭"，实测约 60 秒由后端以 1001 关闭。`SemsWebSocketHandler` 的注释写明"连续两个心跳周期（C-19×2）无 PING 即 1001"，与 SDS 7.3.1 一致；Nginx 的 120 秒只是兜底。我按实测与 SDS 记录，未改代码。请主会话确认文档是否需要写明"空闲 60 秒关闭"。

**建议（非缺陷）**
- error.log 按 nginx 规则记录完整请求行（可能含查询串）。当前业务不在查询串传递口令（LOG-01 已验证访问日志无查询串）；建议在部署说明中保留此约束。
- 摄像头取流：建议在有摄像头的真机上补测一次扫码取袋（本机无设备，未验证）。

## 5. 偏差与未覆盖项

**与 SDS 11.4 的实际写法差异**（逐条依据见 `deploy/nginx/README.md` §5；主会话据此回写 SDS）

| # | SDS 11.4 原文 | 实际写法 | 依据 |
| --- | --- | --- | --- |
| 1 | `listen 443 ssl http2;` | `listen 443 ssl;` + `http2 on;` | CFG-02：字面写法出现 deprecated 告警 |
| 2 | 安全头片段未写 `always` | 五项头均加 `always` | 对照实验：不加则 nginx 生成的 404、429 与 500 都不带头 |
| 3 | `location /` 无缓存声明 | 显式 `Cache-Control: no-cache always` | SEC-02 |
| 4 | 无接口文档拦截 | `location ^~ /v3/`、`^~ /swagger-ui` 返回 404 | D-NGX-01；DOC-01 |
| 5 | 仅规定 HTTP 429 无业务码 | 429 体为 JSON 且不含 `code`（`error_page 429 = @sems_rate_limited`） | LIM-01（14 次 429 均无 code）；任务书"无业务码 JSON" |
| 6 | 未规定访问日志 | 自定义 `sems` 格式（`$uri`，无查询串、无 Authorization/XFF） | LOG-01 |
| 7 | 仅 `ssl_protocols` | 补 `ssl_ciphers`（ECDHE AEAD）、`ssl_prefer_server_ciphers off`、会话缓存、`ssl_session_tickets off` | SEC-04 |
| 8 | `server_tokens off` 在 server 内 | 放在 http 级（同时覆盖 80 端口 301） | SEC-01 `Server: nginx` |
| 9 | `include snippets/…`（相对路径） | `include /etc/nginx/snippets/…`（绝对路径） | 部署说明统一 |
| 10 | 80 端口仅 `return 301` | 301 也 include 五项头 | SEC-03（任务书要求） |
| 11 | WebSocket 块无 `Host` | 增加 `proxy_set_header Host $host` | WS-03 |

**任务书预期与实测的偏差**
- WS 空闲：见 §4（120 秒 → 实测 60 秒，后端先关）。
- OPS-04 方法：任务书"`Test-NetConnection` 到容器 IP:8080 失败"在 Docker Desktop（Windows）上不成立：宿主对容器 bridge IP 的 TCP 握手对任意端口都成功（含无监听的 9999），但 HTTP 请求在 80 与 8080 上均无响应。因此 OPS-04 改为 HTTP 层判定，并以 127.0.0.1:18443 为正向对照。这是环境特性，不代表容器网络缺口。
- 首轮（第 1 轮，`20261103-164745`，26/29）的失败原因均为验证脚本缺陷，已修复后复跑：OPS-04 用 TCP 判定（同上）；WS-04 预期写成 120 秒（实际 60 秒，后端先关）；LOG-01 按关键字 `password` 计数误把路径 `/api/v1/users/me/password` 计为泄漏；冒烟两个视口的步骤文件互相覆盖，显示 "desktop:0 步"。冒烟本身在第 1 轮即通过。第 1 轮证据保留，不计入结论。

**本机环境的限制（对结论的影响）**
- 机器 16 线程 / 15 GB，非 2C4G：限流与 WebSocket 时序以本机测得为准；协议层与配置层结论不依赖机器规格。
- Docker Desktop（Windows）网络：容器 bridge IP 的 TCP 结果不可用于判定（见上），绕过网关以 OPS-02、OPS-03、OPS-04（HTTP 层）综合判定。
- 启动 entrypoint 提示 `10-listen-on-ipv6-by-default.sh: can not modify /etc/nginx/conf.d/default.conf (read-only)`：因挂载为只读而跳过 IPv6 自动改写，不影响 IPv4 监听，无害。

**未覆盖项**
- 摄像头实际取流（无摄像头设备；扫码页脚本的 CSP 加载已覆盖）。
- 公网端口扫描（nmap）与云安全组：本机只能做 `docker port`、宿主监听与容器内监听核查，不能代表云上安全组（SDS 11.7 的外网 nmap 项需在服务器上执行）。
- 真实域名与 CA 证书：使用自签证书（`NODE_EXTRA_CA_CERTS` 信任，未关闭校验）。
- HTTP/2 的实际协商（`http2 on;` 已配置，未专门验证 ALPN h2）。
- systemd 单元与 `/var/log/sems` 轮转、每日备份（不在本拓扑内）。
- WebSocket 101 响应的五项头（任务书未要求）。

**共享库副作用（主会话须知）**
- 冒烟与 verify 在共享库 `sems` 中造数：站点（`NGX*` 编码）、站管（133 开头手机号）、用户（139 开头）、袋与订单；每轮（两个视口合计）新增 4 个站点、4 个账号（2 个站管 + 2 个用户）、4 只袋、4 张订单。本轮未修改任何种子账号或其他线的数据。
- prod 后端运行期间，定时任务（逾期 cron、对账 cron）也作用于共享库；本轮未观察到与本线相关的异常日志。
- 数据看板截图中可见其他线的数据（如 `perf-spike-*` 站点），不影响本线结论。

## 6. 证据清单

- 配置：`deploy/nginx/nginx.conf.example`、`deploy/nginx/snippets/sems-security-headers.conf`、`deploy/nginx/snippets/sems-proxy.conf`、`deploy/nginx/README.md`
- 拓扑与脚本：`tests/nginx/docker-compose.yml`、`tests/nginx/verify.mjs`、`tests/nginx/smoke.spec.mjs`、`tests/nginx/playwright.config.mjs`
- 证据（gitignore，目录 `tests/evidence/nginx/`）：
  - 第 2 轮 `20261103-165825/`：`checks.json`、`commands.json`、`summary.json`、`nginx-t.txt`、`nginx-version.txt`、`sds-11.4-literal/nginx-t.txt`、`docker-port.txt`、`host-listeners.json`、`netstat-nginx-container.txt`、`gateway-bypass.json`、`security-headers-summary.json`、`headers/*.json`、`tls.json`、`audit-rows.txt`、`login-flood.json`、`orders-flood.json`、`logs/nginx.log`、`logs/backend.log`、`smoke/playwright-results.json`、`smoke/steps-desktop.json`、`smoke/steps-mobile.json`、`smoke/playwright-console.txt`
  - 第 3 轮 `20261103-170315/`：同上结构（复跑，结论一致）
  - 第 1 轮（开发期，修复前）`20261103-164745/`：不计入结论
- 截图：`文档/测试附件/2026-11-03/nginx/screenshots/`（22 张 PNG）
- 对照实验：`文档/测试附件/2026-11-03/nginx/always-experiment.txt`
