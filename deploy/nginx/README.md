# SEMS Nginx 部署说明

对应 SDS 11.4（Nginx）、9.7（传输与浏览器安全）与基线 C-22、C-23。本目录只放配置模板，**不含真实证书、私钥与口令**；域名、证书路径均为占位。

## 1. 文件

| 文件 | 作用 | 放置位置（服务器） |
| --- | --- | --- |
| `nginx.conf.example` | 站点配置：HTTP→HTTPS、TLS、静态资源、SPA 回退、API 与 WebSocket 代理、C-22 限流 | `/etc/nginx/conf.d/sems.conf` |
| `snippets/sems-security-headers.conf` | SDS 9.7 的五项响应头（均带 `always`） | `/etc/nginx/snippets/` |
| `snippets/sems-proxy.conf` | 反向代理到本机后端 `127.0.0.1:8080` 并覆盖 `X-Real-IP` | `/etc/nginx/snippets/` |

前端构建产物 `frontend/dist/` 上传到 `/opt/sems/frontend/dist/`（与 SDS 11.7 一致）。

## 2. 放置与 http 上下文

`nginx.conf.example` **不含 `http {}` 包裹**。放进 `/etc/nginx/conf.d/` 后，由系统自带 `nginx.conf` 中的 `include /etc/nginx/conf.d/*.conf;` 处于 `http {}` 上下文，因此文件内的 `map`、`limit_req_zone`、`log_format`、`limit_req_status` 均可直接生效。

```bash
sudo cp deploy/nginx/nginx.conf.example /etc/nginx/conf.d/sems.conf
sudo mkdir -p /etc/nginx/snippets /etc/nginx/cert /opt/sems/frontend/dist
sudo cp deploy/nginx/snippets/*.conf /etc/nginx/snippets/
sudo cp -r frontend/dist/. /opt/sems/frontend/dist/
```

若服务器上已有默认站点（如发行版的 `default.conf`），需先移除或停用它，否则两个 `default_server` 会冲突。

## 3. 证书

1. 把正式证书链放到 `/etc/nginx/cert/fullchain.pem`，私钥放到 `/etc/nginx/cert/privkey.pem`，属主 root、权限 600（私钥）。
2. 证书 SAN 须包含 `example.edu`（占位域名，正式部署替换为真实域名）。
3. 证书路径在 `sems.conf` 的 `ssl_certificate` / `ssl_certificate_key` 中；与 `server_name` 一致。
4. 本机测试用的自签证书由 `tests/nginx/verify.mjs` 生成到 `tests/nginx/.certs/`（gitignore），不入库。

## 4. 检查与加载

```bash
sudo nginx -t                      # 语法检查，必须输出 "syntax is ok" 与 "test is successful"
sudo systemctl reload nginx        # nginx -t 通过后再 reload，不要 restart
```

本机验证的语法检查命令见 `tests/nginx/verify.mjs`（CFG-01），使用 `nginx:stable-alpine` 镜像，结果见 `文档/测试附件/2026-11-03/nginx/README.md`。

## 5. 与 SDS 11.4 的差异（实际写法）

以下差异均已在本机 Nginx 1.30（`nginx:stable-alpine`）上核实；SDS 11.4 的示例由主会话回写文档时参照本节。

1. **`listen 443 ssl http2;` → `listen 443 ssl;` + `http2 on;`**。1.25.1 起旧写法发出 `deprecated` 告警（实测见验证 CFG-02）。
2. **安全头片段全部加 `always`**。SDS 9.7 未写明该修饰符；不加时，4xx/5xx、以及 Nginx 自身产生的 404、429 都不带自定义头（临时容器对照实验，结果见 `文档/测试附件/2026-11-03/nginx/always-experiment.txt`；本拓扑的 SEC-01、SEC-05 验证五项头齐全）。
3. **`location /`（SPA）增加 `add_header Cache-Control "no-cache" always`**。SDS 11.4 未设置，`index.html` 仅带 `Last-Modified`，浏览器可能启发式缓存；显式 `no-cache` 保证发布后立即生效。
4. **增加 `location ^~ /v3/` 与 `location ^~ /swagger-ui` 返回 404**。SDS 11.7 的接口文档检查针对直连后端；经 Nginx 时若无此规则，`location /` 的 `try_files` 会把 `/v3/api-docs` 回退为 `index.html`（200，对照实验已确认）。增加后经 Nginx 与容器内直连均为 404（DOC-01）。
5. **429 响应体改为 JSON 且不含 `code`**（`error_page 429 = @sems_rate_limited`）。SDS 只规定 HTTP 429 无业务码；JSON 形态与 API 客户端的解析方式一致。`error_page` 只拦截 Nginx 自身的 limit_req 拒绝，后端返回的 5001（HTTP 429）原样透传。
6. **访问日志使用自定义格式 `sems`**：记录 `$uri`（不含查询串），不记录 `Authorization` 与 `X-Forwarded-For`。SDS 未规定日志格式。注意：error.log 按 Nginx 规则记录完整请求行（可能含查询串），业务上不得把口令放入查询串。
7. **TLS 补充 `ssl_ciphers`（ECDHE 系 AEAD 套件）、`ssl_prefer_server_ciphers off`、会话缓存与 `ssl_session_tickets off`**。SDS 11.4 只写了协议版本。
8. **`server_tokens off` 位于 http 级**（SDS 写在 server 内，效果相同，此处同时覆盖 80 端口的 301 响应）。
9. **`include` 使用绝对路径** `/etc/nginx/snippets/…`（SDS 写的是相对路径 `snippets/…`）。两者在 `prefix` 为 `/etc/nginx` 时等价，绝对路径便于审计。
10. **80 端口 301 响应也 include 安全头片段**。SDS 11.4 未写；任务书要求 301 也带五项头。
11. **WebSocket 块增加 `proxy_set_header Host $host`**（SDS 未写）。

## 6. 行为说明

- 登录限流（C-22）：`10r/m` + `burst=5` + `nodelay`，即一分钟内前约 6 次进入后端，之后 Nginx 直接返回 429。限流键为 `$binary_remote_addr`，**不读取**客户端的 `X-Forwarded-For` / `X-Real-IP`。
- 取袋限流（C-22）：仅 `POST /api/v1/orders` 计数（`map $request_method`），`GET /api/v1/orders/mine` 不受影响。`location = /api/v1/orders` 为精确匹配，带斜杠的 `/api/v1/orders/` 不进入该限流块，但后端对其返回 404，不构成绕过。
- 应用层限流（C-14，5001）与 Nginx 限流（C-22，429）两层并存；Nginx 层先于后端生效。
- WebSocket：`proxy_read_timeout 120s`，大于 C-19 的 30 秒心跳间隔。实测（WS-04）：收到 PONG 后不再发送 PING，连接在约 60 秒时由**后端**以 1001（GOING_AWAY）关闭（`SemsWebSocketHandler`：连续两个心跳周期无 PING），先于 Nginx 的 120 秒读超时生效；Nginx 的超时只在后端不主动关闭时兜底。
- `client_max_body_size 1m`：超过的请求体在 Nginx 层直接 413，不进入后端。
- `server_tokens off`：响应头 `Server` 仅为 `nginx`，不含版本号。
