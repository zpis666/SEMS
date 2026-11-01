package com.sems.module.order.dto;

import com.sems.common.PageQuery;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDateTime;

/** 订单筛选（A36 管理侧，A34 仅用 status）。时间按 borrowed_at 过滤。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class OrderQuery extends PageQuery {

    private String orderNo;

    private String bagCode;

    @Pattern(regexp = "PENDING_USE|IN_USE|RETURNING|FINISHED|CANCELLED|LOST", message = "订单状态不合法")
    private String status;

    @Pattern(regexp = "PICKUP|SEND", message = "订单类型不合法")
    private String orderType;

    /** true 即 overdue_flag=1。 */
    private Boolean overdue;

    /** 平台可选；站管忽略，强制本站相关。 */
    private Long stationId;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime beginTime;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime endTime;
}
