package com.sems.module.recycle.rules;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderRules;
import com.sems.module.order.rules.OrderStatus;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushMessage;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.PatchResult;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.format.DateTimeFormatter;
import java.util.List;

import static com.sems.module.order.rules.OrderRules.ATTR_ORDER;
import static com.sems.module.order.rules.OrderRules.holdingOf;
import static com.sems.module.order.rules.OrderRules.pushOrder;
import static com.sems.module.order.rules.OrderRules.requireStatus;
import static com.sems.module.order.rules.OrderRules.setRef;
import static com.sems.module.order.rules.OrderRules.stationName;
import static com.sems.module.order.rules.OrderRules.transit;
import static com.sems.module.order.rules.OrderStatus.CANCELLED;
import static com.sems.module.order.rules.OrderStatus.FINISHED;
import static com.sems.module.order.rules.OrderStatus.IN_USE;
import static com.sems.module.order.rules.OrderStatus.LOST;
import static com.sems.module.order.rules.OrderStatus.PENDING_USE;
import static com.sems.module.order.rules.OrderStatus.RETURNING;

/**
 * 回收侧规则：T06、T07、T08（基线 4.3，SDS 5.3.3）。确认站恒为操作人所属站点，不校验袋当前所在站。
 */
@Component
public class RecycleTransitionRules implements TransitionRuleProvider {

    static final String FOUND_MARK = "已找回";
    static final String IN_TRANSIT_REMARK = "在途遗失找回";
    private static final DateTimeFormatter FOUND_AT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final OrderRepo repo;
    private final StationMapper stations;

    public RecycleTransitionRules(OrderRepo repo, StationMapper stations) {
        this.repo = repo;
        this.stations = stations;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(t06(), t07(), t08());
    }

    /** T06 直投/申报后回收确认：IN_USE 或 RETURNING；use_count+1；跨站投放备注。 */
    private TransitionRule t06() {
        return TransitionRule.of("T06").event(BagEvent.RECYCLE).from(BagStatus.DELIVERING).to(BagStatus.RECYCLING)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    BagOrder order = holdingOf(repo, ctx);
                    if (!IN_USE.equals(order.getStatus()) && !RETURNING.equals(order.getStatus())) {
                        throw new BizException(ErrorCode.ORDER_STATUS_INVALID);
                    }
                })
                .patch(ctx -> PatchResult.of(ctx.operator().stationId(), 1))
                .action(this::finishByRecycle)
                .build();
    }

    /** T07 未使用回收：PENDING_USE → IDLE，确认站库存 +1，不计 use_count。 */
    private TransitionRule t07() {
        return TransitionRule.of("T07").event(BagEvent.RECYCLE_UNUSED).from(BagStatus.DELIVERING)
                .to(BagStatus.IDLE)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> requireStatus(holdingOf(repo, ctx), PENDING_USE))
                .patch(ctx -> PatchResult.of(ctx.operator().stationId(), 0))
                .action(ctx -> {
                    Long confirm = ctx.operator().stationId();
                    BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
                    transit(repo, order, CANCELLED, w -> w
                            .set(BagOrder::getRecycleStationId, confirm)
                            .set(BagOrder::getCancelledAt, ctx.now()));
                    setRef(ctx, order);
                    pushOrder(ctx, order, CANCELLED);
                    ctx.pushes().add(PushMessage.stockChanged(confirm));
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.operator().stationId(), 1)))
                .build();
    }

    /** T08 回收找回：LOST → RECYCLING；订单保持 LOST，"已找回"备注仅追加一次。 */
    private TransitionRule t08() {
        return TransitionRule.of("T08").event(BagEvent.RECYCLE).from(BagStatus.LOST).to(BagStatus.RECYCLING)
                .roles(Role.STATION_ADMIN)
                .patch(ctx -> PatchResult.of(ctx.operator().stationId(), 0))
                .action(this::foundLost)
                .build();
    }

    private void finishByRecycle(TransitionContext ctx) {
        Long confirm = ctx.operator().stationId();
        BagOrder order = ctx.attr(ATTR_ORDER, BagOrder.class);
        RecyclePayload payload = ctx.payload(RecyclePayload.class);
        boolean returning = RETURNING.equals(order.getStatus());
        boolean crossStation = returning && !confirm.equals(order.getReturnStationId());
        if (crossStation) {
            String cross = "跨站投放：" + stationName(stations, order.getReturnStationId()) + "→"
                    + stationName(stations, confirm);
            ctx.setRemark(payload == null || !StringUtils.hasText(payload.remark())
                    ? cross : cross + "；" + payload.remark());
        } else if (payload != null) {
            ctx.setRemark(StringUtils.hasText(payload.remark()) ? payload.remark() : null);
        }
        transit(repo, order, FINISHED, w -> w
                .set(BagOrder::getRecycleStationId, confirm)
                .set(BagOrder::getFinishedAt, ctx.now()));
        setRef(ctx, order);
        pushOrder(ctx, order, FINISHED);
        if (returning) {
            ctx.pushes().add(PushMessage.todoChanged(order.getReturnStationId()));
            if (crossStation) {
                ctx.pushes().add(PushMessage.todoChanged(confirm));
            }
        }
    }

    private void foundLost(TransitionContext ctx) {
        Long confirm = ctx.operator().stationId();
        BagOrder order = repo.findLatestLostByBag(ctx.bag().id());
        if (order == null) {
            // 在途遗失（T17）找回的袋无订单，只在流转日志记录
            ctx.setRemark(IN_TRANSIT_REMARK);
        } else {
            setRef(ctx, order);
            String reason = order.getLostReason();
            if (reason == null || !reason.contains(FOUND_MARK)) {
                String found = FOUND_MARK + "：" + ctx.now().format(FOUND_AT) + " " + stationName(stations, confirm);
                String updated = reason == null ? found : reason + "；" + found;
                transit(repo, order, LOST, w -> w.set(BagOrder::getLostReason, updated));
            }
        }
        ctx.pushes().add(PushMessage.dashboardChanged());
    }
}
