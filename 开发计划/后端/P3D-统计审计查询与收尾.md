# P3-D module.stats + 审计日志查询 + 配置收尾（5 个端点）

先读 `P3-00-业务模块共同约定.md`。SDS 重点：5.6、6.7、7.5.3、7.6、7.7；基线第 6 章"周转率"定义、C-25。

## 1 module.stats（A52~A55，全部仅 PLATFORM_ADMIN）

- 聚合 SQL 写 `resources/mapper/stats/StatsMapper.xml`（只用 `#{}`），口径严格照 SDS 7.7.1~7.7.4。
- `GET /stats/overview`：袋总数、8 状态分布补 0、今日取袋数、进行中订单、逾期订单（`overdue_flag=1` 且在持）、近 30 天平台周转率（两位小数，`BigDecimal` HALF_UP）。
- `GET /stats/order-trend?days=`、`GET /stats/turnover?days=`：`days` 1~90，默认 30，越界 3001（C-25）。趋势返回 `{dates[], pickup[], send[], finished[]}`，按日补 0，日期 `yyyy-MM-dd`。周转率返回每站 `{stationId, stationName, finishedCount, circulatingCount, turnover}`。
- `GET /stats/stock-distribution`：`{stations[], series:[{status, data[]}]}`，终态不计。
- "今日"与时间区间用注入的 `Clock` 计算后作为参数传入 SQL，不用 `CURDATE()/NOW()`。
- C-25 的 1/90/30 目前没有 `sems.*` 配置键（基线第 9 章该行配置键为"—"），在 `StatsService` 里定义为常量并注释 `// C-25`。

## 2 审计日志查询（A56）

`GET /audit-logs`（平台）：放 `audit` 包（`AuditLogController`、`AuditQueryService`），筛选 `module`、`action`、`result`、`userId`、`beginTime/endTime`，分页，按 `created_at` 倒序；只读，不提供任何修改/删除接口。

## 3 收尾

- `src/test/resources/application-test.yml`：两个 cron 设为 `"-"`（SDS 7.5.3，禁用定时触发）——先检查 `StockReconcileJob`（P2-B）与 `OverdueScanJob`（P3-B）的 `@Scheduled` 用的是 `cron = "${sems.job.xxx}"`，`-` 才会生效。不要改 `ConfigContractTest` 对主 `application.yml` 的断言。
- `config/OpenApiConfig`：确认分组/安全方案正常；dev 下 `/v3/api-docs` 可访问（P4 会写 57 端点契约测试，你这里不写）。

## 4 测试

- 单元：`StatsServiceTest`（周转率公式、分母为 0 → 0、days 边界 0/1/90/91、趋势补 0）。
- 集成：`StatsIT`（用 `JdbcTemplate` 构造：2 站、若干各状态袋、今天与 3 天前的 PICKUP/SEND 订单、FINISHED 订单 → 断言 overview 各数、趋势对应日期的值、分布、周转率）；`AuditLogQueryIT`（触发一次 2001 后能按 result=DENIED 查到；USER 访问 2001）。
