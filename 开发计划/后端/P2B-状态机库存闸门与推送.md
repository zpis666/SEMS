# P2-B 状态机核心 + 库存闸门 + WebSocket 推送（与 P2-A 并行）

先读：`00-总计划.md` 第 2 节；基线第 4 章（全部）、5（bag、bag_transfer_log、Redis 键空间）、6.1、9（C-12、C-13、C-19、C-26~C-28）章；SDS 3.3、3.4、3.5、7.2、7.3。

构建：`.\mvnw.cmd -q "-Dsems.build.dir=target-p2b" ...`。P2-A 同时在改 `security`、`module.auth`、`module.user`，**你不要碰这些**；你只写 `statemachine`、`stock`、`push` 三个包及其测试、`resources/lua/stock_*.lua`、`config/WebSocketConfig`。

## 1 主会话裁决（SDS 未写清或自相矛盾之处，按此执行）

1. **`statemachine` 不依赖 `module.*`**（SDS 2.6）。但 SDS 3.4.4 示例里状态机直接用 `BagMapper`/`Bag`/`orderMapper`/`userMapper`，与此矛盾。裁决：
   - `statemachine` 自带 `StateMachineMapper`（`@Mapper`，SQL 写在 `resources/mapper/statemachine/StateMachineMapper.xml`，只用 `#{}`），提供：`selectBagByCode`、`casUpdate`（SDS 3.4.4 要点 2 的 SQL）、`insertBag`（T00 用）、`lockUser(userId)`（`SELECT id FROM sys_user WHERE id=? FOR UPDATE`）、`countHolding(userId)`（基线 4.2 在持袋数口径）、`existsOrderByClientRequestIdAndBag(crId, bagId)`。
   - 袋在状态机内用 `statemachine.BagSnapshot` record 表示（id、bagCode、spec、stationId、status、useCount、maxUseCount、version、batchNo），`TransitionContext.bag()` 返回它。`module.bag.entity.Bag` 继续给查询用。
   - `BagTransferLog` 实体与 mapper 已在 `statemachine`（P1），保持。
2. **`stock` 包** 自带 `StockMapper`：`countIdle(stationId)`（基线 4.1 权威口径）、`listAllStationIds()`。StockGate 重建、对账、推送 `STOCK_CHANGED.available` 都用它。
3. **T00 建档**：`fire(CREATE)` 时不读袋，由状态机 `insertBag`（status=PENDING_IN、version=0、use_count=0）后写日志（from_status 为 NULL）。T00 需要在**调用方事务内**批量执行（P3-A 会在 `@Transactional` 里串行生成流水号并逐只 fire），所以 `fire` 用的 `TransactionTemplate` 传播行为保持默认 `REQUIRED`：有外层事务时加入，没有时新开。其余事件的调用方**不得**在外层开事务（各袋独立事务）。afterCommit 回调在外层事务提交后执行，行为一致。
4. **跨模块数据**：规则在 `ctx` 里交换数据用 `ctx.attr(key, value)` / `ctx.attr(key, Class)`，状态机不认识订单等模块实体。
5. **幂等回查**：载荷若实现 `IdempotentPayload { String clientRequestId(); }`，补偿时才可做"提交结果未知"回查（SDS 7.2.4）。

## 2 statemachine 包（类与签名，P3 各模块按此调用）

```java
public record Operator(Long userId, Role role, Long stationId) { static Operator of(LoginUser u); }
public interface TransitionPayload {}                       // 各模块的载荷 record 实现它；可为 null
public interface IdempotentPayload extends TransitionPayload { String clientRequestId(); }
public record PatchResult(Long stationId, int useCountDelta) { static PatchResult none(); static PatchResult of(Long stationId, int delta); }
public final class TransitionRule { /* SDS 3.4.2；builder: TransitionRule.of("T06").event().from().to().roles(...).guard().patch().action().stock().build() */
    // guard/patch/action/stock 未设置时取空实现；requireRole(Operator) 不满足 → 2001
}
public final class TransitionContext { /* SDS 3.4.2：bag()、event()、rule()、operator()、payload(Class)、now()、
    refType/refNo/remark 的 getter+setter、stockAdjusts()、pushes()、attr(..)、markCompensated() */ }
public interface TransitionRuleProvider { List<TransitionRule> rules(); }
public class TransitionRegistry { /* SDS 3.4.3，重复注册 fail-fast；find、size、allRules() */ }
public record TransitionResult(BagSnapshot before, BagStatus to, String ruleId, TransitionContext ctx) {}
public class BagStateMachine {
    public TransitionResult fire(String bagCode, BagEvent event, Operator op, TransitionPayload payload);
    // CREATE：bagCode 为新袋码，payload 必须是 CreateBagPayload(spec, stationId, maxUseCount, batchNo)
}
```

`fire` 严格按 SDS 3.4.4 与要点 1~5 实现（基线 4.5 步骤 1~6）。补充：
- 袋不存在 → 3002；注册表无规则 → 4001（`BizException`，审计由全局异常处理器/BatchExecutor 完成，**状态机内不重复写审计**）。
- 写日志：`station_id` 取转移后的站点（patch 有值用 patch，否则原站；T00 用载荷站点）；`operator_id/role` 取 Operator；`ref_type` 默认 `NONE`。
- afterCommit 内两个副作用各自 try/catch（`safely`），绝不向外抛。
- `TransactionTemplate` 自建（基于 `PlatformTransactionManager`），不要用 `@Transactional` 注解在 fire 上（补偿逻辑必须在事务外）。

## 3 stock 包

- `StockGate`：SDS 7.2.3、7.2.4、7.2.5 原样实现（`tryDeduct`、`rebuild`、`compensateOnce`、`applyAdjusts`）；脚本 `lua/stock_deduct.lua`、`lua/stock_adjust.lua` 照 SDS 7.2.2；`StockAdjust(stationId, delta)` record。错误码用 `ErrorCode.STOCK_INSUFFICIENT`（SDS 写的 `STOCK_NOT_ENOUGH` 以 P1 枚举名为准）。只捕获连接类异常（`RedisConnectionFailureException`、`QueryTimeoutException`，以及 Lettuce 抛出的 `RedisSystemException` 中 cause 为连接异常的情况——自行判断并在报告说明）。
- "提交结果未知"判定 `isCommitOutcomeUnknown`：`TransactionSystemException`、`DataAccessResourceFailureException`、`CannotCreateTransactionException` 之外的异常都视为确定回滚。
- `StockReconcileJob`：SDS 7.2.6；`@Scheduled(cron = "${sems.job.reconcile-cron}")`；单站方法 `reconcileStation(stationId)` 公开，供单站即时对账复用。
- 单站即时对账：`reconcileSoon(stationId)` 异步执行（用一个小线程池 `stockExecutor`，在 `config/AsyncConfig` 里加 Bean），每站节流 C-27（内存 `ConcurrentHashMap<stationId, lastTime>` 即可）。

## 4 push 包与 WebSocket

- `PushMessage(String channel, String type, Map<String,Object> data)`；工厂方法：`orderChanged(userId, orderNo, status, bagCode)`、`stockChanged(stationId)`（`available` 在发送时由 `StockMapper.countIdle` 计算并同时发往 `station:{id}` 与 `platform`）、`todoChanged(stationId)`、`dashboardChanged()`。信封 `{"type","data","ts"}`（基线 6.1）。
- `SessionRegistry`（SDS 7.3.2）、`PushService.publish(List<PushMessage>)`：独立线程池 `push-`（核心 2，Bean 放 `AsyncConfig`），单会话失败 DEBUG 并移除。
- `SemsWebSocketHandler`（`TextWebSocketHandler`）+ `config/WebSocketConfig`（端点 `/ws`，原生 WebSocket，不用 STOMP、不用 SockJS；`setAllowedOrigins` 先放 `*`，在报告中提醒部署时收紧）：
  - 首帧 `AUTH` 超时 C-19 → 关闭 4401；首帧非 AUTH → 4401；认证调用 `security.TokenAuthenticator.authenticate`（P2-A 实现；你这边编译只依赖接口，**测试里 Mock 它**）；mustChangePassword 的用户也允许连接。
  - 成功回 `AUTH_OK`，按角色绑定唯一频道（基线 6.1）；`PING` → 复查令牌（再次 authenticate）通过回 `PONG`，否则 4401；60 秒无 PING 关闭（1001 Going Away，SDS 7.3.1 末条）。
  - 鉴权失败写审计（module `WS`、action `AUTH`、DENIED、IP 用握手时的远端地址——握手请求里取 `IpUtils` 需要 HttpServletRequest，用 `HandshakeInterceptor` 把 `IpUtils.clientIp` 结果放入 session attributes）。

## 5 测试（全部必须通过）

单元（`src/test/java/com/sems/unit/statemachine/`、`unit/stock/`、`unit/push/`）：
- `TransitionRegistryTest`：重复注册 (from,event) 启动失败；重复 CREATE 失败；find/size。
- `BagStateMachineTest`（Mock `StateMachineMapper`、`StockGate`、`PushService`，用真实 `TransactionTemplate` + 测试用 `PlatformTransactionManager` 桩，或 `TransactionSynchronizationManager.initSynchronization()` 手动驱动）：用**测试内自定义的假规则**覆盖：袋不存在 3002；无规则 4001；角色不符 2001；guard 抛码透传；CAS 0 行 → 4002；BORROW 时预扣成功后事务失败 → 补偿一次（且仅一次）；提交结果未知 + 订单已存在 → 不补偿；Redis 不可用（tryDeduct 返回 false）失败不补偿；afterCommit 副作用抛异常不影响返回值、不触发补偿；日志字段（from/to/event/方向/站点/操作人）正确；CREATE 走 insertBag 且 from_status 为空。
- 20/101 全组合测试**不在本阶段**（规则由 P3 提供），P4 完成。
- `StockGateTest`（Mock `StringRedisTemplate`）：返回 1/0/-1 各分支；-1 重建后重试；连接异常降级返回 false；业务异常上抛；`applyAdjusts` 吞异常。
- `SemsWebSocketHandlerTest`：Mock 会话与 `TokenAuthenticator`：非 AUTH 首帧 4401；认证失败 4401 + 审计；成功绑定正确频道（三种角色）；PING 复查失败 4401。

集成（继承 `AbstractIT`）：
- `StockGateIT`（真实 Redis + MySQL）：键不存在时重建为 DB COUNT（先用 SQL 直接插入测试站点与若干 IDLE 袋）；扣到 0 后 4003；`stock_adjust` 键不存在时不建键；对账：手动把 Redis 改错后 `reconcileStation` 修正、两次读数不一致时不写回（可用较小的 C-28 测试覆盖值或直接调用内部方法，自定）。
- `BagStateMachineIT`：注册一个测试专用 `@TestConfiguration` 规则提供者（例如 `IDLE --T_TEST--> REPAIRING` 不行，因为事件枚举固定——改用真实事件 `REPAIR` 的假规则，仅在该测试上下文生效；注意 P3 合入后可能与真实 T11 冲突：**把这个测试规则放在独立的 Spring 上下文（`@SpringBootTest(classes=...)` 只装配状态机相关 Bean）或在 P3 合入后改为用真实规则**，在报告中说明你的选择）验证：真实 CAS 更新 version+1、日志落库、afterCommit 后 Redis 调整、回滚时日志不落库且 Redis 不变。

命令：`compile` 后 `.\mvnw.cmd -q "-Dsems.build.dir=target-p2b" verify`。

## 6 报告

文件清单；对外 API 摘要（上面第 2 节类的最终签名，P3 会照此写规则）；你对第 3 节"连接类异常"识别的做法；测试数与结果；存疑点。
