package com.sems.module.allocation.dto;

import com.sems.common.PageQuery;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 调拨单列表筛选（A45）。站管的 stationId 被忽略，强制为本站（源或目标）。
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class AllocationQuery extends PageQuery {

    @Pattern(regexp = "CREATED|IN_TRANSIT|COMPLETED|CANCELLED", message = "状态取值不合法")
    private String status;

    /** 仅平台有效：源或目标为该站的调拨单。 */
    private Long stationId;
}
