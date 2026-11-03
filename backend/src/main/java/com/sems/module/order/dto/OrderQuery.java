package com.sems.module.order.dto;

import com.sems.common.PageQuery;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.LocalDateTime;

/** 订单筛选，A34（我的订单）与 A36（订单查询）共用。时间按 borrowed_at 过滤。 */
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

    /** 借、还、回收站点之一匹配。A36 中站管忽略此参数，强制本站相关。 */
    private Long stationId;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime beginTime;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private LocalDateTime endTime;
}
