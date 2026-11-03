package com.sems.module.order.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import com.sems.module.order.dto.LostReq;
import com.sems.module.order.dto.OrderQuery;
import com.sems.module.order.dto.OrderVO;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderPayloads.LostPayload;
import com.sems.module.order.rules.OrderStatus;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;

/** 订单管理侧：列表与确认遗失（A36、A37）。 */
@Service
public class OrderAdminService {

    private final BagStateMachine machine;
    private final OrderRepo repo;
    private final DataScopeChecker dataScope;
    private final SemsProperties props;

    public OrderAdminService(BagStateMachine machine, OrderRepo repo, DataScopeChecker dataScope,
                             SemsProperties props) {
        this.machine = machine;
        this.repo = repo;
        this.dataScope = dataScope;
        this.props = props;
    }

    /** A36 订单查询。站管强制本站相关（借、还、回收站点之一），忽略前端站点参数。 */
    public PageResult<OrderVO> list(OrderQuery query) {
        Page<BagOrder> page = query.toPage(props.getPage().getMaxSize());
        Long scope = dataScope.stationScopeOrNull();
        Long station = scope != null ? scope : query.getStationId();
        LambdaQueryWrapper<BagOrder> wrapper = OrderFilter.of(query, station)
                .orderByDesc(BagOrder::getBorrowedAt);
        Page<BagOrder> result = repo.page(page, wrapper);
        return PageResult.of(result, result.getRecords().stream().map(OrderVO::of).toList());
    }

    /** A37 确认遗失（T16）。先校验在持状态（4005），时限与原因由规则守卫校验。 */
    public void confirmLost(String orderNo, LostReq req) {
        BagOrder order = repo.findByNo(orderNo);
        if (order == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        if (!OrderStatus.HOLDING.contains(order.getStatus())) {
            throw new BizException(ErrorCode.ORDER_STATUS_INVALID);
        }
        machine.fire(order.getBagCode(), BagEvent.CONFIRM_LOST, Operator.of(CurrentUser.require()),
                new LostPayload(orderNo, req.reason()));
    }
}
