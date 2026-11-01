package com.sems.statemachine;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.push.PushService;
import com.sems.stock.StockGate;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.LocalDateTime;

/**
 * 袋状态变更的唯一入口（基线 4.5，SDS 3.4.4）。
 * 不在 fire 上使用 @Transactional：补偿必须在事务外执行，事务由 TransactionTemplate 显式管理。
 */
@Slf4j
@Component
public class BagStateMachine {

    private final StateMachineMapper mapper;
    private final BagTransferLogMapper logMapper;
    private final TransitionRegistry registry;
    private final StockGate stockGate;
    private final PushService pushService;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final SemsProperties props;

    public BagStateMachine(StateMachineMapper mapper, BagTransferLogMapper logMapper, TransitionRegistry registry,
                           StockGate stockGate, PushService pushService, PlatformTransactionManager txManager,
                           Clock clock, SemsProperties props) {
        this.mapper = mapper;
        this.logMapper = logMapper;
        this.registry = registry;
        this.stockGate = stockGate;
        this.pushService = pushService;
        // 默认 REQUIRED：T00 批量建档时由外层事务统一提交，其余事件各自独立事务
        this.tx = new TransactionTemplate(txManager);
        this.clock = clock;
        this.props = props;
    }

    /**
     * @param bagCode 袋码；CREATE 时为待建档的新袋码
     * @param payload 各事件的载荷，可为 null
     */
    public TransitionResult fire(String bagCode, BagEvent event, Operator op, TransitionPayload payload) {
        // 1. 读袋、查规则
        BagSnapshot before = null;
        if (event != BagEvent.CREATE) {
            before = mapper.selectBagByCode(bagCode);
            if (before == null) {
                throw new BizException(ErrorCode.NOT_FOUND);
            }
        }
        TransitionRule rule = registry.find(before == null ? null : before.status(), event)
                .orElseThrow(() -> new BizException(ErrorCode.ILLEGAL_TRANSITION));
        TransitionContext ctx = new TransitionContext(before, event, rule, op, payload, LocalDateTime.now(clock));

        // 2. 前置校验：角色，再由规则 Guard 检查 DB 数据、归属、时限
        rule.requireRole(op);
        rule.getGuard().check(ctx);

        // 3. 仅 T02：Redis 事务前预扣；库存不足抛 4003 且此时尚未预扣，不需补偿
        boolean deducted = event == BagEvent.BORROW && stockGate.tryDeduct(before.stationId());

        // 4~5. 事务；提交后副作用在 afterCommit 中执行
        try {
            return tx.execute(status -> doTransition(bagCode, ctx));
        } catch (RuntimeException e) {
            // 6. 仅 T02：预扣成功而事务失败 → 同步补偿一次
            if (deducted) {
                compensateOnce(before, ctx, e);
            }
            throw e;
        }
    }

    private TransitionResult doTransition(String bagCode, TransitionContext ctx) {
        TransitionRule rule = ctx.rule();
        Operator op = ctx.operator();
        BagSnapshot before = ctx.bag();
        Long logStationId;

        if (ctx.event() == BagEvent.CREATE) {
            // T00：无前态，直接插入待入库袋
            CreateBagPayload p = ctx.payload(CreateBagPayload.class);
            BagInsert row = new BagInsert();
            row.setBagCode(bagCode);
            row.setSpec(p.spec());
            row.setStationId(p.stationId());
            row.setMaxUseCount(p.maxUseCount());
            row.setBatchNo(p.batchNo());
            mapper.insertBag(row);
            ctx.bindBag(new BagSnapshot(row.getId(), bagCode, p.spec(), p.stationId(), BagStatus.PENDING_IN,
                    0, p.maxUseCount(), 0, p.batchNo()));
            logStationId = p.stationId();
        } else {
            // a. 仅 T02：用户行锁内 COUNT 在持订单（C-01）
            if (ctx.event() == BagEvent.BORROW) {
                mapper.lockUser(op.userId());
                if (mapper.countHolding(op.userId()) >= props.getBorrow().getMaxHolding()) {
                    throw new BizException(ErrorCode.HOLDING_LIMIT);
                }
            }
            // b. 条件更新：最后防线（同一袋只成功一次）
            PatchResult patch = rule.getPatch().compute(ctx);
            int rows = mapper.casUpdate(before.id(), rule.getFrom(), before.version(), rule.getTo(),
                    patch.stationId(), patch.useCountDelta());
            if (rows == 0) {
                throw new BizException(ErrorCode.CONCURRENT_CONFLICT);
            }
            logStationId = patch.stationId() != null ? patch.stationId() : before.stationId();
        }

        // c. 订单联动
        rule.getAction().apply(ctx);

        // d. 流转日志（同一事务）
        BagTransferLog log = new BagTransferLog();
        log.setBagId(ctx.bag().id());
        log.setBagCode(bagCode);
        log.setFromStatus(before == null ? null : before.status());
        log.setToStatus(rule.getTo());
        log.setEvent(ctx.event());
        log.setStockDirection(ctx.event().stockDirection());
        log.setStationId(logStationId);
        log.setOperatorId(op.userId());
        log.setOperatorRole(op.role().name());
        log.setRefType(ctx.getRefType());
        log.setRefNo(ctx.getRefNo());
        log.setRemark(ctx.getRemark());
        logMapper.insert(log);

        ctx.stockAdjusts().addAll(rule.getStock().compute(ctx));

        // 5. 提交后：库存调整与推送；每个副作用自行兜底，异常不得回到 fire 的 catch 中触发补偿
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                safely("库存调整", () -> stockGate.applyAdjusts(ctx.stockAdjusts()));
                safely("WebSocket 推送", () -> pushService.publish(ctx.pushes()));
            }
        });
        return new TransitionResult(before, rule.getTo(), rule.getId(), ctx);
    }

    /**
     * 基线 4.5 第 6 步 / SDS 7.2.4：提交结果未知时先按幂等键回查，已提交则不补偿。
     * 每次 fire 至多进入一次（调用方只在 fire 的单一 catch 中调用），因此无需再做补偿去重。
     */
    private void compensateOnce(BagSnapshot before, TransitionContext ctx, RuntimeException cause) {
        if (StockGate.isCommitOutcomeUnknown(cause) && orderCommitted(ctx, before.id())) {
            log.warn("提交结果未知但订单已存在，视为已提交，不补偿 bagId={}", before.id());
            return;
        }
        stockGate.compensate(before.stationId());
    }

    private boolean orderCommitted(TransitionContext ctx, Long bagId) {
        if (!(ctx.payload() instanceof IdempotentPayload idempotent) || idempotent.clientRequestId() == null) {
            return false;
        }
        try {
            return mapper.existsOrderByClientRequestIdAndBag(idempotent.clientRequestId(), bagId);
        } catch (RuntimeException e) {
            // 回查失败时按未提交补偿：Redis 偏高只多走一次 DB，偏低由对账收敛，均不超发
            log.warn("提交结果回查失败，按未提交补偿 bagId={}", bagId, e);
            return false;
        }
    }

    private static void safely(String what, Runnable action) {
        try {
            action.run();
        } catch (RuntimeException e) {
            log.error("提交后副作用失败（{}），由对账收敛", what, e);
        }
    }
}
