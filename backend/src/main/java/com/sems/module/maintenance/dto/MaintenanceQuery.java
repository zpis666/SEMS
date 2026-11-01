package com.sems.module.maintenance.dto;

import com.sems.common.PageQuery;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDateTime;

/** 维修报废记录查询。站管的站点范围由服务层强制覆盖，忽略前端传值。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class MaintenanceQuery extends PageQuery {

    @Pattern(regexp = "REPAIR|SCRAP", message = "类型只能是 REPAIR 或 SCRAP")
    private String type;

    @Pattern(regexp = "OPEN|CLOSED", message = "状态只能是 OPEN 或 CLOSED")
    private String status;

    @Size(max = 18, message = "袋码长度不正确")
    private String bagCode;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime beginTime;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime endTime;
}
