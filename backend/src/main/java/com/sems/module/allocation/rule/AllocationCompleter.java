package com.sems.module.allocation.rule;

import com.sems.module.allocation.entity.AllocationOrder;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import org.springframework.stereotype.Component;

/** 调拨单收尾判定（SDS 5.3.5 tryComplete）。只依赖 Mapper，供规则与服务共同调用，避免与状态机循环依赖。 */
@Component
public class AllocationCompleter {

    private final AllocationOrderMapper orderMapper;
    private final AllocationDetailMapper detailMapper;

    public AllocationCompleter(AllocationOrderMapper orderMapper, AllocationDetailMapper detailMapper) {
        this.orderMapper = orderMapper;
        this.detailMapper = detailMapper;
    }

    /**
     * 已点出库完成且无在途明细时置为 COMPLETED。须在调用方事务内执行。
     *
     * @return 本次是否完成了单据
     */
    public boolean tryComplete(Long allocationId) {
        AllocationOrder order = orderMapper.selectByIdForUpdate(allocationId);
        if (order == null || !Boolean.TRUE.equals(order.getDispatchFinished()) || !"IN_TRANSIT".equals(order.getStatus())) {
            return false;
        }
        if (detailMapper.countShippedForUpdate(allocationId) > 0) {
            return false;
        }
        return orderMapper.markCompleted(allocationId) == 1;
    }
}
