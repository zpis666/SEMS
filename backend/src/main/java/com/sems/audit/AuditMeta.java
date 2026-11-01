package com.sems.audit;

/**
 * 请求属性中的审计元数据（SDS 7.6.2）。
 * 拦截器读取 @AuditLog 写入 ATTR；全局异常处理器据此为安全事件记审计。
 */
public record AuditMeta(String module, String action) {

    /** 请求属性名：module/action。 */
    public static final String ATTR = "AUDIT_META";

    /** 请求属性名：拦截器入口 System.nanoTime()，用于安全事件耗时。 */
    public static final String START_ATTR = "AUDIT_START_NANOS";
}
