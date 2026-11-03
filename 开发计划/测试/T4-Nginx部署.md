# T4 Nginx 部署配置与上线检查

先读 `开发计划/测试/00-总计划.md`，再读：SDS 9.7（网络与部署安全）、11.1~11.8（部署设计；11.4 是配置要点，11.7 是上线检查表）、SDS 12.7 的 ST-07/ST-08；基线 C-22、C-23、第 10 章；SRS NFR-DEP-01~05、NFR-SEC-11/12。

## 目标

1. 交付可直接使用的 Nginx 配置：`deploy/nginx/nginx.conf.example` + `deploy/nginx/snippets/sems-security-headers.conf` + `deploy/nginx/snippets/sems-proxy.conf` + `deploy/nginx/README.md`（部署步骤：放哪、证书、`nginx -t`、reload；占位域名 `example.edu`；不含真实证书/口令）。
2. 用 Docker 搭一个**与生产同构**的本机拓扑，把 SDS 11.7 的上线检查逐项执行并留证据，附带真实浏览器经 Nginx 的冒烟截图。

## 配置要求（以 SDS 11.4 为蓝本，以实测可用为准）

- 文件放进 `conf.d/` 即在 `http{}` 上下文生效（含 `map`、`limit_req_zone`）；README 写明这一点。
- 限流 C-22：登录 `10r/m burst=5`、取袋 `30r/m burst=10`（仅 `POST /api/v1/orders`，GET 不受影响，用 `map $request_method`），超限 **429 且无业务码**。
- 五项安全响应头（SDS 9.7 的值）必须带 `always`，并出现在：`/`、`/assets/`、`/api/*`（含后端返回的 4xx/5xx）、301 跳转、Nginx 自身产生的 404/413/429 响应。注意"子 `location` 中声明 `add_header` 会覆盖上级"——每个有 `add_header` 的 `location` 都要重新 include 片段；`/assets/` 的 `Cache-Control` 只出现**一条**。
- TLS 仅 1.2/1.3；`server_tokens off`；`client_max_body_size 1m`（实测 2 MB 请求体 → 413）；80 → 443 的 301；`/ws` 升级与 `proxy_read_timeout 120s`；`X-Real-IP` 用 `$remote_addr` **覆盖**。
- SDS 11.4 的示例写法与你实测的 Nginx 版本不兼容或已弃用处（如 `listen 443 ssl http2;` 在新版有弃用告警）请采用当前版本推荐写法，并把"SDS 11.4 → 实际写法"的差异逐条记入 README 第 5 节，主会话据此回写 SDS。
- 基线要求 CSP 为 SDS 9.7 所列值；若真实页面（Element Plus、ECharts、摄像头扫码、WebSocket、二维码预览）在该 CSP 下出现违规（console 报 CSP 错误或功能失效），**不要私改值**，按"发现"记录违规的指令与页面，并给出建议值。

## 本机拓扑（`tests/nginx/`）

- `tests/nginx/docker-compose.yml`（项目名 `sems-v1-ngx`，容器名带 `sems-v1-ngx-`；**不要碰 `sems-v1-mysql/redis` 和旧版 `sems-*` 容器**）：
  - `nginx`：镜像 `nginx:stable-alpine`（本机已拉取，1.30.x），只发布 `127.0.0.1:18080→80`、`127.0.0.1:18443→443`；挂载 `deploy/nginx/` 的配置与片段（只读）、`frontend/dist` 到 `/opt/sems/frontend/dist`（只读）、`tests/nginx/.certs/`（自签证书，gitignore，由脚本生成，SAN 含 `example.edu` 与 `localhost`）。
  - `backend`：`eclipse-temurin:21-jre`（首次需 `docker pull`），`network_mode: "service:nginx"`（与 Nginx 同网络命名空间，于是后端 `remoteAddr` 是 127.0.0.1，`X-Real-IP` 受信逻辑与生产一致），只读挂载 `backend/target-run/sems-backend-1.0.0.jar`，**prod profile**（`SPRING_PROFILES_ACTIVE=prod`；`server.address=127.0.0.1`；springdoc 关闭）。环境变量按 SDS 11.2：`SEMS_JWT_SECRET`、`SPRING_DATASOURCE_URL=jdbc:mysql://host.docker.internal:3316/sems?...`、账号 `sems_app`、`SPRING_DATA_REDIS_HOST=host.docker.internal`、`SPRING_DATA_REDIS_PORT=6389`、**`SPRING_DATA_REDIS_DATABASE=3`**、`SEMS_QRCODE_BASE_URL=https://example.edu`。口令从 `deploy/docker/.env` 读入（用 compose `--env-file` 或脚本在进程内注入），**不写进任何被跟踪文件、不打印**。
- `tests/nginx/verify.mjs`（或 `run.ps1` + `.mjs`）：一条命令完成"生成证书 → 起拓扑 → 逐项检查 → 写证据 → 收拾"，`-KeepUp` 之类开关可保留拓扑便于调试。证据写 `tests/evidence/nginx/<时间戳>/`。脚本里读取验证码用 `SEMS_REDIS_DB=3`，账号用 `getAccount('ngx-admin')`；经 Nginx 的 API 调用走 `https://localhost:18443`，Node 里用 `NODE_EXTRA_CA_CERTS` 指向自签证书（不要全局关闭证书校验）；注意 Nginx 登录限流 10r/m 会影响你自己的脚本，登录一次缓存令牌。
- 先用 `docker run --rm -v ... nginx:stable-alpine nginx -t` 做语法检查，把输出放进证据。

## SDS 11.7 上线检查表（每项一条结果，附命令与响应摘录）

| 检查项 | 方法 |
| --- | --- |
| 健康检查 | `https://localhost:18443/api/health` → `{"status":"UP"}` |
| 端口暴露 | `docker port`/`docker inspect` 证明只发布 18080、18443；宿主上 8080 之外无后端端口映射；从宿主尝试连接容器的 8080 不通（注意宿主 8080 是 dev 实例，要说明区分方式） |
| 绕过网关 | 说明容器内后端只监听 127.0.0.1（`ss -ltn` 或日志）；宿主侧 `Test-NetConnection` 到容器 IP:8080 失败 |
| 安全头 | 对 `/`、`/assets/<某文件>`、`/api/health`、`/api/v1/orders/mine`（401）、不存在路径、301 响应逐一检查五项齐全且无重复 |
| HTTP 跳转 | `http://localhost:18080/x?y=1` → 301 → `https://…/x?y=1` |
| 限流 | 一分钟内连续登录请求 20 次：前几次进入后端，之后出现 429（无业务码 JSON）；`POST /api/v1/orders` 连发 > 40 次出现 429，而 `GET /api/v1/orders/mine` 同期不受影响 |
| 接口文档关闭 | 经 Nginx 与容器内直连 `/v3/api-docs`、`/swagger-ui.html` 均 404 |
| 附加：SPA 回退 | `/m/bag/SJB-M-2611-00001-X`、`/station/workbench` 返回 `index.html`（200） |
| 附加：缓存 | `/assets/*.js` 的 `Cache-Control` 含 `max-age=2592000` 与 `immutable` 且仅一条；`/index.html` 不应被长缓存（若被长缓存→缺陷） |
| 附加：TLS | TLS 1.2、1.3 握手成功；1.1 失败；证书 SAN 正确 |
| 附加：请求体上限 | 2 MB POST → 413，并带安全头 |
| 附加：WebSocket | 经 `wss://localhost:18443/ws`：不发首帧 → 约 10 秒后 4401；正确令牌首帧可收消息；心跳 `PING`→`PONG`；Nginx 对空闲 > 120 秒的行为说明 |
| 附加：IP 伪造（ST-08 经 Nginx 一半） | 带伪造 `X-Forwarded-For`、`X-Real-IP` 发请求（如登录失败/越权产生审计），用 root 只读查询 `audit_log` 的 IP 字段，必须是真实对端地址（Docker 网关地址），不是伪造值；同时验证伪造头不会改变限流计数键 |
| 附加：日志 | Nginx access/error 日志中不应出现令牌（`Authorization` 默认不记录；检查日志格式未包含它）、查询串中无口令 |
| 闭环冒烟（NFR-DEP-05） | 用 `frontend/node_modules` 里的 `@playwright/test` 写 `tests/nginx/smoke.spec.mjs`（`ignoreHTTPSErrors` 仅对本拓扑），经 Nginx 完成：取件主链（用户登录 → 打开 `/m/bag/{袋码}` 取袋 → 启用登记 → 申报归还 → 站管回收）与寄件主链（站点直投回收），双视口 1440×900 与 390×844 各截关键页（登录页、结果卡、订单详情、回收结果、数据看板），`console.error` 与 CSP 违规必须为 0。前置数据（站点、袋、账号）用 API 造；截图放 `文档/测试附件/2026-11-03/nginx/screenshots/` |

## 产出

- `deploy/nginx/{nginx.conf.example,snippets/*.conf,README.md}`；`tests/nginx/{docker-compose.yml,verify.mjs,smoke.spec.mjs,README.md(可并入 verify 头部注释)}`；`.certs/` 已 gitignore。
- `文档/测试附件/2026-11-03/nginx/README.md`：模板 §4 + 上线检查表逐项结果（通过/失败/未执行）+ "SDS 11.4 与实际配置差异"清单 + 截图目录。
- 收尾：拓扑用 `docker compose down -v` 清理（只清自己的 `sems-v1-ngx` 项目）；`tests/nginx/.certs` 不入库。

## 完成标准

配置通过 `nginx -t`；上线检查表全部有结果；拓扑可由一条命令复跑两次均通过；发现的问题（配置缺陷、CSP 违规、后端在 prod profile 下的异常）如实记入 README。
