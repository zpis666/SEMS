package com.sems.module.inventory.dto;

import com.sems.common.PageQuery;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** 盘点记录筛选（A43）。站管的 stationId 被忽略，强制本站。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class InventoryQuery extends PageQuery {

    /** 仅平台有效。 */
    private Long stationId;
}
