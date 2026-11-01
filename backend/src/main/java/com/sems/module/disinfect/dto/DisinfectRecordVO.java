package com.sems.module.disinfect.dto;

import com.sems.module.disinfect.entity.DisinfectRecord;

import java.time.LocalDateTime;

/** 消毒记录出参。 */
public record DisinfectRecordVO(
        Long id,
        String batchNo,
        Long stationId,
        String bagCode,
        String method,
        String result,
        String defectDesc,
        Long operatorId,
        LocalDateTime disinfectedAt) {

    public static DisinfectRecordVO of(DisinfectRecord r) {
        return new DisinfectRecordVO(r.getId(), r.getBatchNo(), r.getStationId(), r.getBagCode(), r.getMethod(),
                r.getResult(), r.getDefectDesc(), r.getOperatorId(), r.getDisinfectedAt());
    }
}
