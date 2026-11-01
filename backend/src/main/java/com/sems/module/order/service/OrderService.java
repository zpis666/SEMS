package com.sems.module.order.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import com.sems.module.order.dto.BorrowReq;
import com.sems.module.order.dto.MyOrderPageVO;
import com.sems.module.order.dto.OrderDetailVO;
import com.sems.module.order.dto.OrderQuery;
import com.sems.module.order.dto.OrderVO;
import com.sems.module.order.dto.ReturnReq;
import com.sems.module.order.dto.StartReq;
import com.sems.module.order.dto.TimelineVO;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderPayloads.BorrowPayload;
import com.sems.module.order.rules.OrderPayloads.OrderRefPayload;
import com.sems.module.order.rules.OrderPayloads.ReturnPayload;
import com.sems.module.order.rules.OrderPayloads.StartUsePayload;
import com.sems.module.order.rules.OrderStatus;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.util.Objects;

import static com.sems.module.order.rules.OrderRules.ATTR_ORDER_NO;
import static com.sems.module.order.rules.OrderRules.requireStatus;

/** 用户侧订单动作与查询（A30~A35）。订单联动在规则 Action 内完成，这里只做前置校验与调用 fire。 */
@Service
public class OrderService {

    private final BagStateMachine machine;
    private final OrderRepo repo;
    private final DataScopeChecker dataScope;
    private final SemsProperties props;

    public OrderService(BagStateMachine machine, OrderRepo repo, DataScopeChecker dataScope,
                        SemsProperties props) {
        this.machine = machine;
        this.repo = repo;
        this.dataScope = dataScope;
        this.props = props;
    }

    /** A30 扫码取袋。先按 clientRequestId 回放；提交结果未知时回查一次（基线 4.5 第 6 步）。 */
    public OrderVO borrow(BorrowReq req) {
        LoginUser me = CurrentUser.require();
        BagOrder existing = repo.findByClientRequestId(req.clientRequestId());
        if (existing != null) {
            return replay(existing, me.userId());
        }
        try {
            TransitionResult result = machine.fire(req.bagCode(), BagEvent.BORROW, Operator.of(me),
                    new BorrowPayload(req.orderType(), req.clientRequestId()));
            return OrderVO.of(repo.findByNo(result.ctx().attr(ATTR_ORDER_NO, String.class)));
        } catch (BizException e) {
            if (e.getErrorCode() != ErrorCode.CONCURRENT_CONFLICT) {
                throw e;
            }
            return replayAfterFailure(req.clientRequestId(), me.userId(), e);
        } catch (DuplicateKeyException e) {
            return replayAfterFailure(req.clientRequestId(), me.userId(), e);
        }
    }

    /** A31 撤回。 */
    public void cancel(String orderNo) {
        BagOrder order = ownedOrder(orderNo, OrderStatus.PENDING_USE);
        machine.fire(order.getBagCode(), BagEvent.CANCEL, operator(), new OrderRefPayload(orderNo));
    }

    /** A32 启用登记。 */
    public void start(String orderNo, StartReq req) {
        BagOrder order = ownedOrder(orderNo, OrderStatus.PENDING_USE);
        machine.fire(order.getBagCode(), BagEvent.START_USE, operator(), new StartUsePayload(orderNo,
                req.pickupCodes(), req.parcelCount(), req.expressCompany(), req.trackingNo(),
                req.recipientName(), req.recipientPhone()));
    }

    /** A33 申报归还。 */
    public void declareReturn(String orderNo, ReturnReq req) {
        BagOrder order = ownedOrder(orderNo, OrderStatus.IN_USE);
        machine.fire(order.getBagCode(), BagEvent.DECLARE_RETURN, operator(),
                new ReturnPayload(orderNo, req.returnStationId()));
    }

    /** A34 我的订单。 */
    public MyOrderPageVO mine(OrderQuery query) {
        LoginUser me = CurrentUser.require();
        Page<BagOrder> page = query.toPage(props.getPage().getMaxSize());
        var wrapper = new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getUserId, me.userId())
                .eq(query.getStatus() != null, BagOrder::getStatus, query.getStatus())
                .orderByDesc(BagOrder::getCreatedAt);
        Page<BagOrder> result = repo.page(page, wrapper);
        PageResult<OrderVO> view = PageResult.of(result, result.getRecords().stream().map(OrderVO::of).toList());
        return new MyOrderPageVO(view.records(), view.total(), view.pageNum(), view.pageSize(),
                repo.countHolding(me.userId()));
    }

    /** A35 订单详情：本人 / 平台 / 借还回收站点之一为本站的站管。 */
    public OrderDetailVO detail(String orderNo) {
        BagOrder order = requireOrder(orderNo);
        checkViewable(order);
        var timeline = repo.timeline(orderNo).stream().map(TimelineVO::of).toList();
        return new OrderDetailVO(OrderVO.of(order), timeline);
    }

    private OrderVO replayAfterFailure(String clientRequestId, long userId, RuntimeException cause) {
        BagOrder existing = repo.findByClientRequestId(clientRequestId);
        if (existing == null) {
            throw cause;
        }
        return replay(existing, userId);
    }

    private OrderVO replay(BagOrder existing, long userId) {
        if (!Objects.equals(existing.getUserId(), userId)) {
            throw new BizException(ErrorCode.PARAM_INVALID, "幂等键已被其他用户使用");
        }
        return OrderVO.of(existing);
    }

    /** 先查单（3002）、校验本人（2002）、再校验订单状态（4005），避免落到状态机的 4001。 */
    private BagOrder ownedOrder(String orderNo, String expectedStatus) {
        BagOrder order = requireOrder(orderNo);
        dataScope.requireSelf(order.getUserId());
        requireStatus(order, expectedStatus);
        return order;
    }

    private BagOrder requireOrder(String orderNo) {
        BagOrder order = repo.findByNo(orderNo);
        if (order == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        return order;
    }

    private void checkViewable(BagOrder order) {
        if (dataScope.isPlatform()) {
            return;
        }
        LoginUser me = CurrentUser.require();
        if (me.role() == Role.STATION_ADMIN) {
            Long station = me.stationId();
            if (Objects.equals(station, order.getBorrowStationId())
                    || Objects.equals(station, order.getReturnStationId())
                    || Objects.equals(station, order.getRecycleStationId())) {
                return;
            }
            throw new BizException(ErrorCode.FORBIDDEN_DATA);
        }
        dataScope.requireSelf(order.getUserId());
    }

    private static Operator operator() {
        return Operator.of(CurrentUser.require());
    }
}
