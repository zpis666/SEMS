package com.sems.audit;

import java.time.LocalDateTime;

/** 审计日志出参（A56）。paramsMasked 已在写入时脱敏。 */
public record AuditLogVO(
        Long id,
        Long userId,
        String role,
        String module,
        String action,
        String target,
        String httpMethod,
        String requestUri,
        String paramsMasked,
        String result,
        Integer errorCode,
        String ip,
        Integer costMs,
        LocalDateTime createdAt) {

    static AuditLogVO from(AuditLogEntity e) {
        return new AuditLogVO(e.getId(), e.getUserId(), e.getRole(), e.getModule(), e.getAction(),
                e.getTarget(), e.getHttpMethod(), e.getRequestUri(), e.getParamsMasked(), e.getResult(),
                e.getErrorCode(), e.getIp(), e.getCostMs(), e.getCreatedAt());
    }
}
