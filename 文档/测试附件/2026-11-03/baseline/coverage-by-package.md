# JaCoCo 分包覆盖（单元 + 集成合并）

来源：`tests/evidence/baseline/20261103-163039/backend-run2/jacoco/jacoco.xml`（2026-11-03 第二次 `clean verify`，退出码 0）。第一次运行的同一报告逐项相同。

门禁（`backend/pom.xml`，基线第 12 章）：BUNDLE 行 ≥ 70%；`com.sems.statemachine` 分支 = 100%；`module.order`、`module.recycle`、`stock`、`security` 行 ≥ 70%。

| 分组 | 行覆盖（覆盖/总数） | 行 % | 分支覆盖（覆盖/总数） | 分支 % | 门禁 |
| --- | --- | ---: | --- | ---: | --- |
| **BUNDLE（全部）** | 2807/2982 | 94.13 | 784/982 | 79.84 | 行 ≥70%：通过 |
| audit | 124/135 | 91.85 | 51/68 | 75 | — |
| common | 210/237 | 88.61 | 114/150 | 76 | — |
| config | 79/81 | 97.53 | 4/6 | 66.67 | — |
| module.allocation | 214/222 | 96.4 | 58/74 | 78.38 | — |
| module.auth | 149/159 | 93.71 | 38/46 | 82.61 | — |
| module.bag | 181/189 | 95.77 | 34/48 | 70.83 | — |
| module.disinfect | 123/124 | 99.19 | 28/30 | 93.33 | — |
| module.inventory | 79/83 | 95.18 | 13/14 | 92.86 | — |
| module.maintenance | 150/151 | 99.34 | 25/30 | 83.33 | — |
| module.order | 339/376 | 90.16 | 77/118 | 65.25 | 行 ≥70%：通过 |
| module.recycle | 95/104 | 91.35 | 30/38 | 78.95 | 行 ≥70%：通过 |
| module.station | 88/92 | 95.65 | 18/28 | 64.29 | — |
| module.stats | 104/104 | 100 | 29/30 | 96.67 | — |
| module.stockrecord | 29/29 | 100 | 16/16 | 100 | — |
| module.user | 130/138 | 94.2 | 37/50 | 74 | — |
| push | 155/177 | 87.57 | 33/45 | 73.33 | — |
| root | 1/3 | 33.33 | 0/0 | - | — |
| security | 197/201 | 98.01 | 74/79 | 93.67 | 行 ≥70%：通过 |
| statemachine | 248/251 | 98.8 | 64/64 | 100 | 分支 100%：通过 |
| stock | 112/126 | 88.89 | 41/48 | 85.42 | 行 ≥70%：通过 |

说明：分组按包名归并（`module.<名>` 含其全部子包，如 `module.order` 含 controller、service、rules、repo、job、dto）；`root` 为 `com.sems` 根包自身的类。
