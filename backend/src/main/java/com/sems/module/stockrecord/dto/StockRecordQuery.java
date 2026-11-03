package com.sems.module.stockrecord.dto;

import com.sems.common.PageQuery;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.StockDirection;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDateTime;

/** 出入库流水筛选（A51）。站管的 stationId 被忽略，强制本站。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class StockRecordQuery extends PageQuery {

    private String bagCode;

    /** IN 或 OUT；NONE 不属于出入库流水，传入 3001。 */
    @Schema(allowableValues = {"IN", "OUT"})
    private StockDirection direction;

    private BagEvent event;

    /** 仅平台有效。 */
    private Long stationId;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime beginTime;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime endTime;
}
