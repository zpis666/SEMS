package com.sems.module.order.repo;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.mapper.BagOrderMapper;
import com.sems.module.order.rules.OrderStatus;
import com.sems.statemachine.BagTransferLog;
import com.sems.statemachine.BagTransferLogMapper;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

/** 订单表的读写入口。订单状态更新一律带前态条件（SDS 3.5）。 */
@Component
public class OrderRepo {

    private final BagOrderMapper mapper;
    private final BagTransferLogMapper logMapper;

    public OrderRepo(BagOrderMapper mapper, BagTransferLogMapper logMapper) {
        this.mapper = mapper;
        this.logMapper = logMapper;
    }

    public void insert(BagOrder order) {
        mapper.insert(order);
    }

    /** 袋的在持订单（基线 4.2：一袋至多一个）。 */
    public Optional<BagOrder> findHolding(Long bagId) {
        return Optional.ofNullable(mapper.selectOne(new LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getBagId, bagId)
                .in(BagOrder::getStatus, OrderStatus.HOLDING)));
    }

    /** 该袋最近一条遗失订单（T08 找回备注用），可能没有。 */
    public BagOrder findLatestLostByBag(Long bagId) {
        List<BagOrder> lost = mapper.selectList(new LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getBagId, bagId)
                .eq(BagOrder::getStatus, OrderStatus.LOST)
                .orderByDesc(BagOrder::getLostAt));
        return lost.isEmpty() ? null : lost.get(0);
    }

    public BagOrder findByNo(String orderNo) {
        return mapper.selectOne(new LambdaQueryWrapper<BagOrder>().eq(BagOrder::getOrderNo, orderNo));
    }

    public BagOrder findByClientRequestId(String clientRequestId) {
        return mapper.selectOne(new LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getClientRequestId, clientRequestId));
    }

    public boolean orderNoExists(String orderNo) {
        return mapper.selectCount(new LambdaQueryWrapper<BagOrder>().eq(BagOrder::getOrderNo, orderNo)) > 0;
    }

    /** 快递公司 + 运单号唯一（基线 4.4 / C-15）。 */
    public boolean trackingExists(String expressCompany, String trackingNo) {
        return mapper.selectCount(new LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getExpressCompany, expressCompany)
                .eq(BagOrder::getTrackingNo, trackingNo)) > 0;
    }

    /** 在持袋数（基线 4.2 唯一口径）。 */
    public int countHolding(Long userId) {
        return Math.toIntExact(mapper.selectCount(new LambdaQueryWrapper<BagOrder>()
                .eq(BagOrder::getUserId, userId)
                .in(BagOrder::getStatus, OrderStatus.HOLDING)));
    }

    public Page<BagOrder> page(Page<BagOrder> page, Wrapper<BagOrder> wrapper) {
        return mapper.selectPage(page, wrapper);
    }

    /**
     * 订单状态与字段的条件更新（SDS 3.5）：WHERE id=? AND status=前态。
     * 影响行数 0 返回 false，由调用方映射为 4005。
     */
    public boolean transit(BagOrder order, String to, Consumer<LambdaUpdateWrapper<BagOrder>> fields) {
        LambdaUpdateWrapper<BagOrder> wrapper = new LambdaUpdateWrapper<BagOrder>()
                .eq(BagOrder::getId, order.getId())
                .eq(BagOrder::getStatus, order.getStatus())
                .set(BagOrder::getStatus, to)
                .setSql("version = version + 1");
        fields.accept(wrapper);
        return mapper.update(null, wrapper) == 1;
    }

    /** C-02 逾期标记：只置位，不清除（SDS 7.5.1）。 */
    public int markOverdue(LocalDateTime borrowedBefore) {
        return mapper.update(null, new LambdaUpdateWrapper<BagOrder>()
                .set(BagOrder::getOverdueFlag, true)
                .eq(BagOrder::getOverdueFlag, false)
                .in(BagOrder::getStatus, OrderStatus.HOLDING)
                .lt(BagOrder::getBorrowedAt, borrowedBefore));
    }

    /** 订单流转时间线（bag_transfer_log 中 ref_type=ORDER 且 ref_no=订单号）。 */
    public List<BagTransferLog> timeline(String orderNo) {
        return logMapper.selectList(new LambdaQueryWrapper<BagTransferLog>()
                .eq(BagTransferLog::getRefType, "ORDER")
                .eq(BagTransferLog::getRefNo, orderNo)
                .orderByAsc(BagTransferLog::getCreatedAt)
                .orderByAsc(BagTransferLog::getId));
    }
}
