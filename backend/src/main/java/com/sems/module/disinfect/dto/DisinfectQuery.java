package com.sems.module.disinfect.dto;

import com.sems.common.PageQuery;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDateTime;

/** 消毒记录筛选（A41）。站管的 stationId 被忽略，强制本站。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class DisinfectQuery extends PageQuery {

    private String batchNo;
    private String bagCode;
    private DisinfectResult result;
    private DisinfectMethod method;
    /** 仅平台有效。 */
    private Long stationId;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime beginTime;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime endTime;
}
