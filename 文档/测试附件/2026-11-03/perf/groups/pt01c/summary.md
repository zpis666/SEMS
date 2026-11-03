# T3 性能测试汇总（prod-like 覆盖（dev profile；INFO 日志、Hikari 20、Tomcat 线程上限 200；springdoc 仍开启）· 限 2 逻辑核）

运行目录：`20261103-193034-prod-like-2core-pt01c`；生成：2026-11-03T11:43:51.849Z

## PT-01 / PT-01b（C-21 两轮口径，HTTP 层）

未执行。
## PT-01b 定时对账（NFR-REL-04，C-13，等待上限自 PT-01b 结束起算）

未执行。
## PT-01 首轮（JMeter 版，borrow-spike.jmx，同一时刻 N 人）

未执行。
## PT-02 / PT-03 / PT-04（并发场景）

未执行。
## JMeter 取样统计（p95.mjs 从 jtl 重算，预热已剔除；错误率含业务拒绝）

未执行。
## 交叉核对：JMeter 报告 95 分位 vs p95.mjs（差 > 5% 须解释）

未生成 JMeter 报告。
## 中间件与后端资源峰值（docker stats 与 JVM 每 5 s 采样）

未采样。
## PT-05（回收与确认遗失并发，夹具直改库）

未执行。
## PT-01c（Redis 停止后的首轮）

来源：`pt01c.json`，总判定：**未通过**

- 首轮（Redis 停止）：成功 0，码分布 `{"-1":500}`，耗时 2026-11-03T11:31:43.040Z → 2026-11-03T11:32:13.243Z，HTTP P50/P95/P99 30069/30111/30112 ms
- 终态：IDLE 3，订单 97，巡检违例 0；Redis PING PONG；验证码接口 code=0
- 日志窗口：Redis 降级 WARN 0 行，ERROR 0 行

| 断言 | 结果 | 说明 |
| --- | --- | --- |
| burst 前置：Redis 不可达（已停止） | 通过 | `` |
| 首轮（Redis 停止）：成功数恰为袋数 | **未通过** | `{"successes":0,"bags":100}` |
| 首轮（Redis 停止）：其余仅 4001 / 4002 | **未通过** | `{"-1":500}` |
| 首轮（Redis 停止）：DB IDLE = 袋数 − 成功数 | 通过 | `{"idle":100}` |
| verify：Redis 已恢复（PING=PONG） | 通过 | `` |
| verify：验证码接口正常（经 Redis 读写，code=0） | 通过 | `{"code":0,"status":200}` |
| verify：后端健康（UP） | 通过 | `{"status":200}` |
| 终态：该站 IDLE = 0 | **未通过** | `{"idle":3}` |
| 终态：订单数 = 袋数 | **未通过** | `{"orders":97,"bags":100}` |
| 终态：一致性巡检（@max_holding=3）无违例 | 通过 | `{"violations":0,"sample":[]}` |
| Redis 停止期间 ERROR 日志条数（待主会话裁决是否属于预期降级） | 符合（advisory） | `{"errors":0,"top":{}}` |

## 已排除的无效尝试（保留证据，不计入上表）

无。
