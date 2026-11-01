package com.sems.module.recycle.service;

import com.sems.common.BatchExecutor;
import com.sems.common.BatchResult;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.MaskUtils;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderStatus;
import com.sems.module.recycle.dto.PendingRecycleVO;
import com.sems.module.recycle.dto.RecycleReq;
import com.sems.module.recycle.mapper.BagStatusRow;
import com.sems.module.recycle.mapper.PendingRecycleRow;
import com.sems.module.recycle.mapper.RecycleQueryMapper;
import com.sems.module.recycle.rules.RecyclePayload;
import com.sems.security.CurrentUser;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

/** 回收确认单一入口（ADR-07，SDS 5.3.3）：按袋状态与在持订单状态选事件，规则内再校验。 */
@Service
public class RecycleService {

    private final BagStateMachine machine;
    private final BatchExecutor batchExecutor;
    private final OrderRepo orders;
    private final RecycleQueryMapper query;

    public RecycleService(BagStateMachine machine, BatchExecutor batchExecutor, OrderRepo orders,
                          RecycleQueryMapper query) {
        this.machine = machine;
        this.batchExecutor = batchExecutor;
        this.orders = orders;
        this.query = query;
    }

    public BatchResult recycle(RecycleReq req) {
        batchExecutor.validateCodes(req.bagCodes());
        Operator operator = Operator.of(CurrentUser.require());
        return batchExecutor.run(req.bagCodes(), bagCode -> machine.fire(bagCode, eventFor(bagCode), operator,
                new RecyclePayload(req.remark())));
    }

    /** DELIVERING 且在持订单为 PENDING_USE → RECYCLE_UNUSED；其余一律 RECYCLE（由注册表判定合法性）。 */
    private BagEvent eventFor(String bagCode) {
        BagStatusRow bag = query.findBagByCode(bagCode);
        if (bag == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        if ("DELIVERING".equals(bag.getStatus())) {
            Optional<BagOrder> holding = orders.findHolding(bag.getId());
            if (holding.isPresent() && OrderStatus.PENDING_USE.equals(holding.get().getStatus())) {
                return BagEvent.RECYCLE_UNUSED;
            }
        }
        return BagEvent.RECYCLE;
    }

    public List<PendingRecycleVO> pending() {
        Long stationId = CurrentUser.require().stationId();
        return query.findPending(stationId).stream()
                .map(RecycleService::toVO)
                .toList();
    }

    private static PendingRecycleVO toVO(PendingRecycleRow row) {
        return new PendingRecycleVO(row.getOrderNo(), row.getBagCode(), row.getOrderType(),
                row.getReturnDeclaredAt(), MaskUtils.maskPhone(row.getUserPhone()));
    }
}
