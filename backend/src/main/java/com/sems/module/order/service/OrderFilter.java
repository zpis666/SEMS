package com.sems.module.order.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sems.module.order.dto.OrderQuery;
import com.sems.module.order.entity.BagOrder;
import org.springframework.util.StringUtils;

/**
 * 订单列表共用的筛选条件（A34 我的订单、A36 订单查询）。只拼装筛选字段，
 * 数据范围（本人 / 站管本站）与排序由调用方追加。
 */
final class OrderFilter {

    private OrderFilter() {
    }

    /** station 为空不按站点过滤；非空时匹配借、还、回收站点之一。 */
    static LambdaQueryWrapper<BagOrder> of(OrderQuery query, Long station) {
        LambdaQueryWrapper<BagOrder> wrapper = new LambdaQueryWrapper<BagOrder>()
                .eq(StringUtils.hasText(query.getOrderNo()), BagOrder::getOrderNo, query.getOrderNo())
                .eq(StringUtils.hasText(query.getBagCode()), BagOrder::getBagCode, query.getBagCode())
                .eq(StringUtils.hasText(query.getStatus()), BagOrder::getStatus, query.getStatus())
                .eq(StringUtils.hasText(query.getOrderType()), BagOrder::getOrderType, query.getOrderType())
                .eq(query.getOverdue() != null, BagOrder::getOverdueFlag, query.getOverdue())
                .ge(query.getBeginTime() != null, BagOrder::getBorrowedAt, query.getBeginTime())
                .le(query.getEndTime() != null, BagOrder::getBorrowedAt, query.getEndTime());
        if (station != null) {
            wrapper.and(w -> w.eq(BagOrder::getBorrowStationId, station)
                    .or().eq(BagOrder::getReturnStationId, station)
                    .or().eq(BagOrder::getRecycleStationId, station));
        }
        return wrapper;
    }
}
