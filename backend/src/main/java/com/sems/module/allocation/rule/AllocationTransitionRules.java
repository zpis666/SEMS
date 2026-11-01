package com.sems.module.allocation.rule;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.allocation.dto.AllocationPayload;
import com.sems.module.allocation.entity.AllocationDetail;
import com.sems.module.allocation.entity.AllocationOrder;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.stock.StockAdjust;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.PatchResult;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import org.springframework.stereotype.Component;

import java.util.List;

/** 调拨相关转移：T14 出库、T15 核收、T17 在途遗失（基线 4.3，SDS 5.3.5）。 */
@Component
public class AllocationTransitionRules implements TransitionRuleProvider {

    private static final String ATTR_ALLOCATION = "allocation";
    private static final String REF_ALLOCATION = "ALLOCATION";
    private static final String SHIPPED = "SHIPPED";

    private final AllocationOrderMapper orderMapper;
    private final AllocationDetailMapper detailMapper;
    private final AllocationCompleter completer;
    private final DataScopeChecker scope;
    private final SemsProperties props;

    public AllocationTransitionRules(AllocationOrderMapper orderMapper, AllocationDetailMapper detailMapper,
                                     AllocationCompleter completer, DataScopeChecker scope, SemsProperties props) {
        this.orderMapper = orderMapper;
        this.detailMapper = detailMapper;
        this.completer = completer;
        this.scope = scope;
        this.props = props;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(transferOutRule(), transferInRule(), confirmInTransitLostRule());
    }

    /** T14 调拨出库：IDLE → TRANSFERRING，源站库存 −1。 */
    private TransitionRule transferOutRule() {
        return TransitionRule.of("T14")
                .event(BagEvent.TRANSFER_OUT).from(BagStatus.IDLE).to(BagStatus.TRANSFERRING)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    AllocationOrder order = loadOrder(ctx);
                    scope.requireOwnStation(order.getFromStationId());
                    boolean open = "CREATED".equals(order.getStatus()) || "IN_TRANSIT".equals(order.getStatus());
                    if (!open || Boolean.TRUE.equals(order.getDispatchFinished())) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                    // 袋属源站：操作者已是源站，此处确认袋所在站点即源站
                    scope.requireOwnStation(ctx.bag().stationId());
                    if (findDetail(order.getId(), ctx.bag().id()) != null) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                })
                .action(ctx -> {
                    AllocationOrder order = ctx.attr(ATTR_ALLOCATION, AllocationOrder.class);
                    // 条件更新失败即已满额或已点出库完成（ADR-03）
                    if (orderMapper.incrementShipped(order.getId()) == 0) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                    AllocationDetail detail = new AllocationDetail();
                    detail.setAllocationId(order.getId());
                    detail.setBagId(ctx.bag().id());
                    detail.setBagCode(ctx.bag().bagCode());
                    detail.setStatus(SHIPPED);
                    detail.setShippedAt(ctx.now());
                    detail.setShippedBy(ctx.operator().userId());
                    detailMapper.insert(detail);
                    ctx.setRefType(REF_ALLOCATION);
                    ctx.setRefNo(order.getAllocationNo());
                    ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), -1)))
                .build();
    }

    /** T15 调拨入库：TRANSFERRING → IDLE，袋归入目标站，目标站库存 +1。 */
    private TransitionRule transferInRule() {
        return TransitionRule.of("T15")
                .event(BagEvent.TRANSFER_IN).from(BagStatus.TRANSFERRING).to(BagStatus.IDLE)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    AllocationOrder order = loadOrder(ctx);
                    scope.requireOwnStation(order.getToStationId());
                    AllocationDetail detail = findDetail(order.getId(), ctx.bag().id());
                    if (detail == null || !SHIPPED.equals(detail.getStatus())) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                })
                .patch(ctx -> PatchResult.of(ctx.attr(ATTR_ALLOCATION, AllocationOrder.class).getToStationId(), 0))
                .action(ctx -> {
                    AllocationOrder order = ctx.attr(ATTR_ALLOCATION, AllocationOrder.class);
                    if (detailMapper.markReceived(order.getId(), ctx.bag().id(), ctx.operator().userId()) == 0) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                    orderMapper.incrementReceived(order.getId());
                    completer.tryComplete(order.getId());
                    ctx.setRefType(REF_ALLOCATION);
                    ctx.setRefNo(order.getAllocationNo());
                    ctx.pushes().add(PushMessage.stockChanged(order.getToStationId()));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.attr(ATTR_ALLOCATION, AllocationOrder.class).getToStationId(), 1)))
                .build();
    }

    /** T17 确认在途遗失：TRANSFERRING → LOST，距出库满 C-05 小时后方可确认。 */
    private TransitionRule confirmInTransitLostRule() {
        return TransitionRule.of("T17")
                .event(BagEvent.CONFIRM_LOST).from(BagStatus.TRANSFERRING).to(BagStatus.LOST)
                .roles(Role.PLATFORM_ADMIN)
                .guard(ctx -> {
                    AllocationOrder order = loadOrder(ctx);
                    AllocationDetail detail = findDetail(order.getId(), ctx.bag().id());
                    if (detail == null || !SHIPPED.equals(detail.getStatus())) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                    if (ctx.now().isBefore(detail.getShippedAt().plusHours(props.getAllocation().getLostHours()))) {
                        throw new BizException(ErrorCode.LOST_TIME_NOT_REACHED);
                    }
                })
                .action(ctx -> {
                    AllocationOrder order = ctx.attr(ATTR_ALLOCATION, AllocationOrder.class);
                    if (detailMapper.markLost(order.getId(), ctx.bag().id()) == 0) {
                        throw new BizException(ErrorCode.ALLOCATION_INVALID);
                    }
                    completer.tryComplete(order.getId());
                    ctx.setRefType(REF_ALLOCATION);
                    ctx.setRefNo(order.getAllocationNo());
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .build();
    }

    /** 读取调拨单并放入上下文供 Patch/Action 使用；单不存在为 3002。 */
    private AllocationOrder loadOrder(TransitionContext ctx) {
        AllocationPayload payload = ctx.payload(AllocationPayload.class);
        AllocationOrder order = orderMapper.selectById(payload.allocationId());
        if (order == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        ctx.putAttr(ATTR_ALLOCATION, order);
        return order;
    }

    private AllocationDetail findDetail(Long allocationId, Long bagId) {
        return detailMapper.selectOne(new LambdaQueryWrapper<AllocationDetail>()
                .eq(AllocationDetail::getAllocationId, allocationId)
                .eq(AllocationDetail::getBagId, bagId));
    }
}
