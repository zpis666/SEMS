package com.sems.module.stockrecord.dto;

import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.BagTransferLog;
import com.sems.statemachine.StockDirection;

import java.time.LocalDateTime;

/** 出入库流水出参（来自 bag_transfer_log）。 */
public record StockRecordVO(
        LocalDateTime createdAt,
        String bagCode,
        BagEvent event,
        BagStatus fromStatus,
        BagStatus toStatus,
        StockDirection direction,
        Long stationId,
        Long operatorId,
        String operatorRole,
        String refType,
        String refNo,
        String remark) {

    public static StockRecordVO of(BagTransferLog log) {
        return new StockRecordVO(log.getCreatedAt(), log.getBagCode(), log.getEvent(), log.getFromStatus(),
                log.getToStatus(), log.getStockDirection(), log.getStationId(), log.getOperatorId(),
                log.getOperatorRole(), log.getRefType(), log.getRefNo(), log.getRemark());
    }
}
