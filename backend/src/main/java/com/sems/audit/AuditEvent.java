package com.sems.audit;

/** 审计事件，字段对应 audit_log 列（SDS 7.6.3）。调用线程组装完毕后才提交异步写入。 */
public record AuditEvent(
        Long userId,
        String role,
        String module,
        String action,
        String target,
        String httpMethod,
        String requestUri,
        String paramsMasked,
        AuditResult result,
        Integer errorCode,
        String ip,
        String userAgent,
        long costMs) {
}
