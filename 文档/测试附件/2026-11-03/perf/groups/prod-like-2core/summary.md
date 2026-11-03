# T3 性能测试汇总（prod-like 覆盖（dev profile；INFO 日志、Hikari 20、Tomcat 线程上限 200；springdoc 仍开启）· 限 2 逻辑核）

运行目录：`20261103-192139-prod-like-2core`；生成：2026-11-03T11:43:51.756Z

## PT-01 / PT-01b（C-21 两轮口径，HTTP 层）

| 文件 | 变体 | 袋数 | 用户 | 首轮成功 | 首轮码分布 | 首轮 P50/P95/P99 (ms) | 第二轮 尝试/成功 | 累计 | 终态 IDLE | 终态 Redis | 断言 |
| --- | --- | ---: | ---: | ---: | --- | --- | --- | ---: | ---: | ---: | --- |
| A1-spike/pt01-spike.json | spike | 100 | 500 | 100 | `{"0":100,"4001":370,"4002":15,"4003":15}` | 1519/2075/2120 | 0/0 | 100 | 0 | 0 | 通过（失败 0） |


## PT-01b 定时对账（NFR-REL-04，C-13，等待上限自 PT-01b 结束起算）

未执行。
## PT-01 首轮（JMeter 版，borrow-spike.jmx，同一时刻 N 人）

| 来源 | 成功 | 业务码分布 | DB IDLE | 断言 |
| --- | ---: | --- | ---: | --- |
| A1-spike/jmeter/spike-check.json | 100 | `{"0":100,"4001":384,"4002":14,"4003":2}` | 0 | 通过 |

## PT-02 / PT-03 / PT-04（并发场景）

未执行。
## 取袋-撤回循环 结果核对

| 来源 | 取样 | 失败取样 | 撤回后 IDLE / 袋数 | 残留 DELIVERING | 断言 |
| --- | ---: | ---: | --- | ---: | --- |
| A1-spike/borrow/borrow-check.json | 4140 | 0 | 100 / 100 | 0 | 通过 |

## JMeter 取样统计（p95.mjs 从 jtl 重算，预热已剔除；错误率含业务拒绝）

| 来源 | 标签 | 样本 | 错误率 | 吞吐/s | P50 | P90 | P95 | P99 | 最大 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A1-spike/borrow/p95.json | POST /orders | 1919 | 0 | 16.42 | 23 | 30 | 34 | 42 | 107 |
| A1-spike/borrow/p95.json | POST /orders/{orderNo}/cancel | 1920 | 0 | 16.43 | 18 | 24 | 27 | 34 | 97 |
| A1-spike/jmeter/p95.json | POST /orders (spike) | 500 | 0.8 | 164.53 | 2253 | 2922 | 2997 | 3023 | 3034 |
| A1-spike/read/p95.json | GET /bags（台账） | 18714 | 0 | 156.09 | 60 | 271 | 391 | 677 | 1668 |
| A1-spike/read/p95.json | GET /orders/mine | 18707 | 0 | 156.03 | 45 | 214 | 295 | 522 | 1715 |
| A1-spike/read/p95.json | GET /stations | 18712 | 0 | 156.07 | 24 | 64 | 115 | 285 | 1752 |
| A1-spike/read/p95.json | GET /stock-records（流水） | 18720 | 0 | 156.14 | 43 | 196 | 286 | 497 | 1825 |

- `A1-spike/borrow/p95.json` POST /orders 业务码：`{"0":1919}`；HTTP：`{"200":1919}`
- `A1-spike/borrow/p95.json` POST /orders/{orderNo}/cancel 业务码：`{"0":1920}`；HTTP：`{"200":1920}`
- `A1-spike/jmeter/p95.json` POST /orders (spike) 业务码：`{"0":100,"4001":384,"4002":14,"4003":2}`；HTTP：`{"200":100,"409":400}`

## 交叉核对：JMeter 报告 95 分位 vs p95.mjs（差 > 5% 须解释）

| 报告 | 标签 | JMeter pct2(95%) | p95.mjs P95 | 相对差 |
| --- | --- | ---: | ---: | ---: |
| A1-spike/borrow | POST /orders | 34 | 34 | 0.0% |
| A1-spike/borrow | POST /orders/{orderNo}/cancel | 27 | 27 | 0.0% |
| A1-spike/jmeter | POST /orders (spike) | 2997.95 | 2997 | 0.0% |
| A1-spike/read | GET /stations | 115 | 115 | 0.0% |
| A1-spike/read | GET /orders/mine | 295 | 295 | 0.0% |
| A1-spike/read | GET /stock-records（流水） | 286 | 286 | 0.0% |
| A1-spike/read | GET /bags（台账） | 391.25 | 391 | 0.1% |

## 中间件与后端资源峰值（docker stats 与 JVM 每 5 s 采样）

| 进程 | 样本 | CPU 峰值（占 16 逻辑核的百分比，docker 口径） | 内存（末次采样） |
| --- | ---: | ---: | --- |
| sems-v1-mysql | 66 | 105.0% | 528.5MiB / 7.383GiB |
| sems-v1-redis | 66 | 128.3% | 5.832MiB / 7.383GiB |
| sems-backend-java（8083） | 66 | 见 Windows 进程亲和性设置 | 线程峰值 270，RSS 峰值 686 MiB |

## 数据库会话占用（sems_app，每秒采样；Hikari 池大小核对）

- 采样 378 次；峰值 21 个会话。HikariCP 不在 INFO 日志中打印池配置，故以会话峰值佐证：峰值超过 10 即说明池大于默认值 10，达到 20 即与 prod 同款的 maximum-pool-size=20 一致。计数含 Node 脚本 `sql()` 的短连接（+1~2）。

## PT-05（回收与确认遗失并发，夹具直改库）

来源：`pt05/pt05.json`，完成 30/30 轮，总判定：通过

- 终态分类：A（回收先提交）4；B（遗失先提交，回收路由 T08 找回，两者都成功）0；C-lost（遗失胜，回收败）26；ILLEGAL 0
- 错误码组合：`{"回收0/遗失4002":4,"回收4002/遗失0":26}`；一致性巡检违例 0
- 夹具：夹具直改库：每轮自造订单的 bag_order.borrowed_at 回拨 15 天（tests/api/cases/_db.mjs 的 backdateOrderBorrowed）

| 断言 | 结果 | 说明 |
| --- | --- | --- |
| 造数与前置（每轮取袋 + 启用登记）全部成功 | 通过 | `{"failures":[]}` |
| 全部 30 轮的终态落在合法集合 {A, B, C-lost} 内 | 通过 | `{"illegal":[]}` |
| 袋与订单无矛盾（终态组合与分类一致） | 通过 | `` |
| 库存一致：每轮 Redis 库存 = DB IDLE（本轮袋不经 IDLE） | 通过 | `{"mismatched":[]}` |
| 全部轮次结束后一致性巡检（@max_holding=3）无违例 | 通过 | `{"violations":0,"sample":[]}` |
| SDS 12.4 PT-05 口径："只有一个成功，另一个 4001/4002"（路径 B 两者都成功，待主会话裁决） | 符合 SDS（advisory） | `{"B":0,"rounds":30}` |

## PT-01c（Redis 停止后的首轮）

未执行。
## 已排除的无效尝试（保留证据，不计入上表）

无。
