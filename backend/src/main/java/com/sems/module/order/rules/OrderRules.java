package com.sems.module.order.rules;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushMessage;
import com.sems.statemachine.TransitionContext;

import java.util.Objects;
import java.util.function.Consumer;

/** 订单规则共用的守卫与动作辅助（订单与回收两组规则共享）。 */
public final class OrderRules {

    /** 上下文属性：守卫查到的在持订单，动作沿用。 */
    public static final String ATTR_ORDER = "order";
    /** 上下文属性：新建订单号，供 Service 取回。 */
    public static final String ATTR_ORDER_NO = "orderNo";
    public static final String REF_ORDER = "ORDER";

    private static final String STATION_ENABLED = "ENABLED";

    private OrderRules() {
    }

    /** 袋当前在持订单；无则 4005（袋为 DELIVERING 时必有一个，见基线 4.2 不变式）。 */
    public static BagOrder holdingOf(OrderRepo repo, TransitionContext ctx) {
        BagOrder order = repo.findHolding(ctx.bag().id())
                .orElseThrow(() -> new BizException(ErrorCode.ORDER_STATUS_INVALID));
        ctx.putAttr(ATTR_ORDER, order);
        return order;
    }

    /** 在持订单须与载荷单号一致；ownerCheck 时还须属于操作人（2002）。 */
    public static BagOrder requireHolding(OrderRepo repo, TransitionContext ctx, String orderNo, boolean ownerCheck) {
        BagOrder order = holdingOf(repo, ctx);
        if (!Objects.equals(orderNo, order.getOrderNo())) {
            throw new BizException(ErrorCode.ORDER_STATUS_INVALID);
        }
        if (ownerCheck && !Objects.equals(order.getUserId(), ctx.operator().userId())) {
            throw new BizException(ErrorCode.FORBIDDEN_DATA);
        }
        return order;
    }

    public static void requireStatus(BagOrder order, String expected) {
        if (!expected.equals(order.getStatus())) {
            throw new BizException(ErrorCode.ORDER_STATUS_INVALID);
        }
    }

    public static void transit(OrderRepo repo, BagOrder order, String to,
                               Consumer<LambdaUpdateWrapper<BagOrder>> fields) {
        if (!repo.transit(order, to, fields)) {
            throw new BizException(ErrorCode.ORDER_STATUS_INVALID);
        }
    }

    public static void setRef(TransitionContext ctx, BagOrder order) {
        ctx.setRefType(REF_ORDER);
        ctx.setRefNo(order.getOrderNo());
    }

    /** 订单变化推送 + 看板（SDS 3.4.5：每条规则都有 DASHBOARD_CHANGED）。 */
    public static void pushOrder(TransitionContext ctx, BagOrder order, String status) {
        ctx.pushes().add(PushMessage.orderChanged(order.getUserId(), order.getOrderNo(), status, order.getBagCode()));
        ctx.pushes().add(PushMessage.dashboardChanged());
    }

    /** 站点须存在（3002）且启用（4009）。 */
    public static void requireEnabledStation(StationMapper stations, Long stationId) {
        Station station = stations.selectById(stationId);
        if (station == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        if (!STATION_ENABLED.equals(station.getStatus())) {
            throw new BizException(ErrorCode.STATION_DISABLED);
        }
    }

    public static String stationName(StationMapper stations, Long stationId) {
        Station station = stationId == null ? null : stations.selectById(stationId);
        return station == null ? String.valueOf(stationId) : station.getName();
    }
}
