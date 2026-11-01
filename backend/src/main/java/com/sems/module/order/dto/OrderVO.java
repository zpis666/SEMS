package com.sems.module.order.dto;

import com.sems.module.order.entity.BagOrder;

import java.time.LocalDateTime;

/** 订单出参。recipientPhoneMask 入库时已掩码，此处原样输出。 */
public record OrderVO(
        String orderNo,
        String orderType,
        String status,
        String bagCode,
        Long userId,
        Long borrowStationId,
        Long returnStationId,
        Long recycleStationId,
        Boolean overdueFlag,
        String pickupCodes,
        Integer parcelCount,
        String expressCompany,
        String trackingNo,
        String recipientName,
        String recipientPhoneMask,
        String lostReason,
        LocalDateTime borrowedAt,
        LocalDateTime startedAt,
        LocalDateTime returnDeclaredAt,
        LocalDateTime finishedAt,
        LocalDateTime cancelledAt,
        LocalDateTime lostAt) {

    public static OrderVO of(BagOrder o) {
        return new OrderVO(o.getOrderNo(), o.getOrderType(), o.getStatus(), o.getBagCode(), o.getUserId(),
                o.getBorrowStationId(), o.getReturnStationId(), o.getRecycleStationId(), o.getOverdueFlag(),
                o.getPickupCodes(), o.getParcelCount(), o.getExpressCompany(), o.getTrackingNo(),
                o.getRecipientName(), o.getRecipientPhoneMask(), o.getLostReason(), o.getBorrowedAt(),
                o.getStartedAt(), o.getReturnDeclaredAt(), o.getFinishedAt(), o.getCancelledAt(), o.getLostAt());
    }
}
