# tests/ 可复跑测试资产

口径：SDS 第 12 章、基线第 12 章。2026-11-03 的执行结果与结论见 `文档/测试报告.md`，各线精选证据在 `文档/测试附件/2026-11-03/`，任务书在 `开发计划/测试/`。

| 目录 | 内容 | 对应用例 |
| --- | --- | --- |
| `api/` | 接口回归脚本（57 个端点、带证据）、共享库 `lib/`、账号引导 `bootstrap.mjs` | API-xx |
| `api/security/` | 安全测试脚本与 57×4 角色矩阵；`repro/` 为已发现缺陷的最小复现脚本 | ST-01~ST-10 |
| `perf/` | JMeter 计划、造数与并发脚本、P95 交叉核对 | PT-01~PT-05、NFR-PERF |
| `nginx/` | Nginx 上线检查：Docker 同构拓扑、验证脚本、经 Nginx 的浏览器冒烟 | 部署核查、NFR-DEP |
| `supply-chain/` | 依赖漏洞扫描（OSV.dev，OWASP Dependency-Check 的备选） | NFR-SEC-14 |
| `evidence/` | 原始证据输出（gitignore，仅留说明） | — |

`tests/.local/`（gitignore）放测试账号口令、令牌缓存、后端实例日志与 PID，**不入库、不打印**。

## 前置

- Docker Desktop 已运行，`.\scripts\db-up.ps1` 已执行（`sems-v1-mysql` 3316、`sems-v1-redis` 6389）；需要干净种子数据时用 `.\scripts\db-reset.ps1 -Force`。
- JDK 21（`E:\tools-env\jdk-21.0.11+10`）、Node 24；后端 jar：`cd backend; .\mvnw.cmd -DskipTests "-Dsems.build.dir=target-run" clean package`；前端：`cd frontend; npm ci; npm run build`。
- 后端实例用 `.\scripts\run-backend.ps1 -Port <端口> -RedisDb <库号>` 起停；**脚本的 `SEMS_BASE_URL` 与 `SEMS_REDIS_DB` 必须与所连实例一致**（验证码从该 Redis 库读取）。多实例共用同一 MySQL 时，进程内序号（调拨单号、批次号）可能重号，见测试报告 D-T1-04，复跑时不要同时起多个写库实例。

修复后的复测顺序以 `开发计划/测试/R-修复轮次.md` 为准：V4 性能独占（PT-01c 会停止并恢复测试专用 Redis），再 V1 接口独占，最后 V2 安全与 V3 Nginx。每条线结束后停止自己的临时实例。正式压测期间不编译、不运行其他测试。

## 复跑

```powershell
# 1. 账号引导（只在种子数据首次使用时执行一次；重复执行会跳过已登记账号）
.\scripts\run-backend.ps1 -Port 8080 -RedisDb 0
node tests\api\bootstrap.mjs

# 2. 接口回归（退出码 0 = 全部通过且 57/57 端点三方比对一致）
node tests\api\run.mjs [--only=订单,回收] [--publish]

# 3. 安全测试（独立实例与 Redis 库，避免与接口回归互相占用限流计数；约 10 分钟）
.\scripts\run-backend.ps1 -Port 8082 -RedisDb 1
$env:SEMS_BASE_URL = 'http://127.0.0.1:8082'; $env:SEMS_REDIS_DB = '1'
node tests\api\security\run-security.mjs

# 4. 性能测试（自动起 8083 实例；需 JMeter 5.6.3；正式压测前先停掉其他实例）
.\tests\perf\run-all.ps1 -CpuMode unlimited      # 或 -CpuMode 2core

# 5. Nginx 上线检查（一条命令：生成自签证书、起 Docker 拓扑、逐项检查、浏览器冒烟、清理）
node tests\nginx\verify.mjs

# 6. 依赖扫描
Push-Location frontend
try { npm audit --omit=dev --registry=https://registry.npmjs.org/ } finally { Pop-Location }
node tests\supply-chain\osv-scan.mjs --deps <mvnw dependency:list 输出> --out <结果.json>
```

后端与前端自带测试：`cd backend; .\mvnw.cmd clean verify`（单元 + 集成 + JaCoCo 门禁）、`cd frontend; npm run lint; npm run test; npm run e2e`（Playwright FT-01~FT-10）。

## 约定

- 每个用例一个 JSON 证据（令牌、口令已打码），`summary.json` 汇总用例数与端点覆盖；精选结果复制到 `文档/测试附件/<日期>/<线>/`。
- 脚本只经 API 造数；直连数据库仅用于只读核对、`scripts/consistency-check.sql` 巡检与时限夹具（回拨自造订单的时间字段），夹具使用处在各线结果 README 中注明。
- 首轮测试发现的缺陷先报告；已进入修复轮次的改动、复测范围和最终 jar 哈希见 `开发计划/测试/R-修复轮次.md` 与 `文档/测试报告.md` 第 5 章。复测本身不修改被测代码。
