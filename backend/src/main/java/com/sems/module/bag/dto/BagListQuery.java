package com.sems.module.bag.dto;

import com.sems.common.PageQuery;
import com.sems.statemachine.BagStatus;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** 袋台账筛选。站管的站点条件由服务层强制覆盖，忽略前端 stationId。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class BagListQuery extends PageQuery {

    private Long stationId;

    private BagStatus status;

    @Pattern(regexp = "[SML]", message = "规格只能是 S、M、L")
    private String spec;

    @Size(max = 20, message = "批次号长度不正确")
    private String batchNo;

    @Size(max = 18, message = "袋码长度不正确")
    private String bagCode;

    /** 排序：createdAt / bagCode / useCount，形如 "createdAt,desc"。 */
    @Size(max = 60, message = "排序参数过长")
    private String orderBy;
}
