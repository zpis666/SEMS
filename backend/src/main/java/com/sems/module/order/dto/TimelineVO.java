package com.sems.module.order.dto;

import com.sems.statemachine.BagTransferLog;

import java.time.LocalDateTime;

/** 订单袋流转时间线的一条（bag_transfer_log）。 */
public record TimelineVO(
        LocalDateTime time,
        String event,
        String fromStatus,
        String toStatus,
        Long stationId,
        String operatorRole,
        String remark) {

    public static TimelineVO of(BagTransferLog log) {
        return new TimelineVO(log.getCreatedAt(),
                log.getEvent() == null ? null : log.getEvent().name(),
                log.getFromStatus() == null ? null : log.getFromStatus().name(),
                log.getToStatus() == null ? null : log.getToStatus().name(),
                log.getStationId(), log.getOperatorRole(), log.getRemark());
    }
}
