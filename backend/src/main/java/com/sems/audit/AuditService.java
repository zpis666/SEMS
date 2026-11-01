package com.sems.audit;

import com.sems.common.ErrorCode;
import com.sems.common.IpUtils;
import com.sems.security.CurrentUser;
import com.sems.security.LoginUser;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.concurrent.Executor;

/**
 * 统一审计入口（SDS 7.6.1）。调用线程先采集全部字段（请求对象不跨线程），再异步落库；
 * 落库失败只记 ERROR，不影响业务响应。
 */
@Slf4j
@Service
public class AuditService {

    static final int TARGET_MAX_LENGTH = 128;
    static final int USER_AGENT_MAX_LENGTH = 255;

    private final AuditWriter writer;
    private final Executor executor;

    public AuditService(AuditWriter writer, @Qualifier("auditExecutor") Executor executor) {
        this.writer = writer;
        this.executor = executor;
    }

    /** 异步写入已组装好的事件。 */
    public void record(AuditEvent event) {
        executor.execute(() -> writeSafely(event));
    }

    /**
     * 安全事件（1001/2001/2002/4001）：result 固定 DENIED（基线第 7 章）。
     * module/action 取请求属性 AUDIT_META，无则按 URI 推导，action 为 QUERY。
     */
    public void recordSecurityDenied(HttpServletRequest request, ErrorCode errorCode, String target) {
        recordRequest(request, metaOf(request), AuditResult.DENIED, errorCode, target, null, costMs(request));
    }

    /** 写操作（切面）记审计。request 可为空（非 Web 调用）。 */
    public void recordRequest(HttpServletRequest request, AuditMeta meta, AuditResult result,
                              ErrorCode errorCode, String target, String paramsMasked, long costMs) {
        LoginUser user = CurrentUser.get();
        record(new AuditEvent(
                user == null ? null : user.userId(),
                user == null ? null : user.role().name(),
                meta.module(),
                meta.action(),
                truncate(target, TARGET_MAX_LENGTH),
                request == null ? null : request.getMethod(),
                request == null ? null : request.getRequestURI(),
                paramsMasked,
                result,
                errorCode == null ? null : errorCode.getCode(),
                request == null ? null : IpUtils.clientIp(request),
                request == null ? null : truncate(request.getHeader("User-Agent"), USER_AGENT_MAX_LENGTH),
                costMs));
    }

    private void writeSafely(AuditEvent event) {
        try {
            writer.write(event);
        } catch (RuntimeException e) {
            log.error("审计写入失败：module={}, action={}, result={}, uri={}",
                    event.module(), event.action(), event.result(), event.requestUri(), e);
        }
    }

    static AuditMeta metaOf(HttpServletRequest request) {
        if (request != null && request.getAttribute(AuditMeta.ATTR) instanceof AuditMeta meta) {
            return meta;
        }
        return new AuditMeta(deriveModule(request == null ? null : request.getRequestURI()), "QUERY");
    }

    /** /api/v1/orders/xxx → ORDER；未知前缀取首段大写，超 20 字符截断。 */
    static String deriveModule(String uri) {
        if (uri == null) {
            return "OTHER";
        }
        String rest = uri.replaceFirst("^/api(/v1)?/", "");
        String first = rest.split("/")[0];
        if (first.isBlank()) {
            return "OTHER";
        }
        return truncate(first.toUpperCase(Locale.ROOT).replace('-', '_'), 20);
    }

    private static long costMs(HttpServletRequest request) {
        if (request != null && request.getAttribute(AuditMeta.START_ATTR) instanceof Long startNanos) {
            return (System.nanoTime() - startNanos) / 1_000_000;
        }
        return 0;
    }

    static String truncate(String value, int max) {
        if (value == null || value.length() <= max) {
            return value;
        }
        return value.substring(0, max);
    }
}
