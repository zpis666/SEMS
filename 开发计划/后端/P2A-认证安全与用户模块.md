# P2-A 认证安全 + module.auth + module.user（与 P2-B 并行）

先读：`00-总计划.md` 第 2 节；基线第 2.1、5（sys_user、Redis 键空间）、6（认证、用户两组共 12 个端点）、7、9（C-10、C-11、C-14、C-17、C-18）、10 章；SDS 4.2、4.5、5.1、7.1、7.6、9.2~9.5、9.8。

构建：`.\mvnw.cmd -q "-Dsems.build.dir=target-p2a" ...`。P2-B 同时在改 `statemachine`、`stock`、`push` 包，**你不要碰这三个包**。

## 1 主会话已定的契约（不得改签名）

- `security/TokenAuthenticator`（已存在）：你提供实现 `JwtTokenAuthenticator`。P2-B 的 WebSocket 处理器会注入这个接口。
- `security/LoginUser`、`CurrentUser`、`Role`（P1 已建）保持不变。
- **删除 `security/Anonymous`**，改为 SDS 4.2 的 `@RequireRole(value={}, anonymous=false)`；`HealthController` 改标 `@RequireRole(anonymous = true)`。全项目匿名接口恰为：captcha、register、login、health。

## 2 security 包

| 类 | 要求 |
| --- | --- |
| `RequireRole` | SDS 4.2 代码；方法级优先、类级回退 |
| `JwtService` | SDS 7.1.2；`issue(SysUser)` 返回 `IssuedToken(token, expiresIn)`；`parse` 返回 `TokenClaims(userId, role, stationId, tokenVersion, jti, expiresAt)`；显式比对 header alg = HS256；时间取注入的 `Clock`（签发与 JJWT 解析都用它：`Jwts.parser().clock(...)`），便于测试过期 |
| `TokenBlacklist` | `deny(jti, ttlSeconds)` / `isDenied(jti)`；键 `sems:auth:deny:{jti}`；Redis 连接类异常（`RedisConnectionFailureException`、`QueryTimeoutException`）时 `isDenied` 返回 false 并 WARN（基线 4.5 fail-open） |
| `JwtTokenAuthenticator` | 实现 `TokenAuthenticator`：parse → 黑名单 → 主键查 `sys_user`（只查需要的列）→ DISABLED 1005 → role/sid/tv 任一不一致 1001（基线第 7 章认证校验顺序） |
| `AuthInterceptor` | SDS 4.2 的 8 步，顺序严格；第 1 步记录 `AuditMeta.START_ATTR`（`System.nanoTime()`）并把方法上的 `@AuditLog` 写入 `AuditMeta.ATTR`，无注解按 URI 推导（复用 `AuditService.metaOf` 的推导逻辑，必要时把它改为 public）；`afterCompletion` 里 `CurrentUser.clear()`。1006 白名单：`PUT /api/v1/users/me/password`、`POST /api/v1/auth/logout`、`GET /api/v1/users/me` |
| `WebMvcConfig` | 注册拦截器，路径 `/api/**`；排除 springdoc 路径 `/v3/api-docs/**`、`/swagger-ui/**`、`/swagger-ui.html`（这些不是 HandlerMethod 也会被第 1 步放行，但显式排除更清楚） |
| `RateLimit` 注解 + `RateLimiter` | SDS 9.8：`@RateLimit(scope="login", key=IP\|USER)`；Lua 固定窗口（脚本放 `resources/lua/rate_limit.lua`）；上限取 `sems.rate.*`（C-14）；Redis 连接异常放行 + WARN；超限 5001。登录、验证码在 `AuthService` 里直接调用 `RateLimiter.check(...)`（因为匿名接口在第 3 步就放行，到不了第 8 步）；取袋、扫码查袋由 P3 在 Controller 上标注，拦截器第 8 步执行 |
| `DataScopeChecker` | SDS 4.5：`requireSelf(Long ownerUserId)`、`requireOwnStation(Long stationId)`、`isPlatform()`、`stationScopeOrNull()`（站管返回本站 id，平台返回 null 表示不过滤）；失败 2002（审计由全局异常处理器完成） |
| `@ValidPassword` | C-18：8~32 位，至少含字母和数字（约束注解 + 校验器） |
| `PasswordService` | `BCryptPasswordEncoder(10)`；`randomInitialPassword()`：`SecureRandom` 12 位，保证含字母与数字（SDS 9.2） |

## 3 module.auth（A01~A04）与 module.user（A05~A12）

严格按 SDS 5.1.2 的业务顺序实现（登录 8 步、注册、改密、平台账号管理 4 条）。补充：

- `CaptchaService`：4 位字母数字（去掉易混字符），干扰线 + 噪点，返回 `{captchaId, imageBase64}`（`data:image/png;base64,` 前缀由你决定并在报告说明）；`verifyAndConsume` 用 `GETDEL`（读即删，成功失败都作废）；**Redis 连接异常 → 5000**（fail-closed，基线 4.5）。
- 登录失败计数：`sems:auth:fail:{phone}`，`INCR` + 设置 TTL = C-10 锁定时长；用户不存在也走固定假哈希比对。
- 登出：`jti` 入黑名单，TTL = 令牌剩余秒数（≤0 则不写）。
- 登录/注册/登出的审计由 `AuthService` 直接调用 `AuditService.recordRequest(...)`（不加 `@AuditLog`，避免重复），登录成败都记，入参只记掩码手机号。
- 用户 Controller 写接口全部加 `@AuditLog(module="USER", action=...)`（SDS 7.6.6）；改密、重置密码的响应不进审计（切面只记入参，入参的密码字段已脱敏，满足要求）。
- 出参 VO：管理端列表手机号用 `MaskUtils.maskPhone`；`GET /users/me` 返回完整手机号。
- `UserService.bumpTokenVersion(userId)`：`UPDATE sys_user SET token_version=token_version+1 WHERE id=?`，所有吊销场景都经它。
- 站点存在/启用校验（创建站管时 3002/4009）：直接用 `StationMapper` 查询（P1 已建），不要等 P3-A 的 StationService。
- 列表筛选：`role`、`status`、`phone`（精确或前缀，自定并说明），分页走 `PageQuery`（C-09）。
- DTO 字段名：以 SDS 5.1 与基线第 6 章描述为准；请求 DTO 用 record + Bean Validation，昵称 1~20、去首尾空白。

## 4 测试（全部必须通过）

单元（`src/test/java/com/sems/unit/security/`）：
- `JwtServiceTest`：正常签发解析；篡改载荷 → 1001；`alg=none` 令牌 → 1001；用 ≥ 48 字节密钥签的 HS512 令牌 → 1001；过期（用可调 `Clock`）→ 1001；密钥 < 32 字节构造失败。
- `JwtTokenAuthenticatorTest`（Mock mapper/blacklist）：黑名单命中 1001；用户 DISABLED 且 tv 也不一致 → **1005**（顺序）；role/sid/tv 各不一致 → 1001；Redis 异常时黑名单放行。
- `AuthInterceptorTest`：无注解 → 2001；匿名放行；缺 Bearer → 1001；1006 白名单内放行、白名单外 1006；角色不符 2001；成功后 `CurrentUser` 已设置，`afterCompletion` 清除。
- `PasswordRuleTest`、`RateLimiterTest`（Mock Redis 返回 0/1/连接异常）、`DataScopeCheckerTest`。

集成（`src/test/java/com/sems/integration/`，继承 `AbstractIT`，用 `TestRestTemplate` 或 `MockMvc`）：
- `AuthIT`：验证码 → 注册 → 登录 → `GET /users/me` → 登出后旧令牌 1001；验证码错误 1004 且不计失败次数；连续错密码 C-10 次后 1003（即使密码正确）；用户不存在与密码错误返回相同 1002 文案；登录审计已写入 `audit_log`（异步，用轮询等待 ≤ 3 秒）。
  - 测试里拿验证码答案：直接读 Redis `sems:captcha:{id}`（测试专用，生产代码不提供后门）。
- `UserAdminIT`：种子平台管理员首次登录 → 访问其他接口 1006 → 改密后旧令牌 1001 → 新令牌创建站管（返回一次性初始密码）→ 禁用该站管后其旧令牌 **1005** → 重置密码 → 不能禁用自己 3001；USER 访问 `GET /users` → 2001 且 `audit_log` 有 DENIED 记录；只改昵称不递增 token_version、改站点递增。
- 注意种子账号初始密码见基线第 5 章"初始化数据"。

命令：先 `compile`，最后 `.\mvnw.cmd -q "-Dsems.build.dir=target-p2a" verify`（会跑全部单元 + IT；P2-B 的半成品若导致编译失败，按共同约定 4 处理）。

## 5 不做

不碰 `statemachine`、`stock`、`push`；不写站点/袋/订单等业务接口。

## 6 报告

文件清单；12 个端点的路径、角色注解、审计动作一览表；测试数与结果；与 SDS 不一致或你做了取舍的点（如手机号筛选方式、验证码图片格式）。
