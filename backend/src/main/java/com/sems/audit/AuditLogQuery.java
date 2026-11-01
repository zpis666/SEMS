package com.sems.audit;

import com.sems.common.PageQuery;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.time.LocalDateTime;

import org.springframework.format.annotation.DateTimeFormat;

/**
 * 审计日志筛选（A56）。时间区间为 [beginTime, endTime)；时间格式与全局 JSON 一致（yyyy-MM-dd HH:mm:ss）。
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class AuditLogQuery extends PageQuery {

    @Pattern(regexp = "[A-Z_]{1,20}", message = "模块只能是大写字母与下划线")
    private String module;

    @Pattern(regexp = "[A-Z_]{1,32}", message = "动作只能是大写字母与下划线")
    private String action;

    private AuditResult result;

    private Long userId;

    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime beginTime;

    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime endTime;
}
