package com.sems.audit;

import com.sems.common.BatchResult;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.MaskUtils;
import com.sems.common.Result;
import jakarta.servlet.http.HttpServletRequest;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.expression.spel.standard.SpelExpressionParser;
import org.springframework.context.expression.MethodBasedEvaluationContext;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.lang.reflect.Method;
import java.util.Optional;

/**
 * 写操作审计切面（SDS 7.6.1/7.6.2）。
 * 安全事件异常不在此写入，交给全局异常处理器以 DENIED 记录，避免一个请求两条审计。
 */
@Aspect
@Component
public class AuditAspect {

    private static final SpelExpressionParser PARSER = new SpelExpressionParser();
    private static final DefaultParameterNameDiscoverer PARAMS = new DefaultParameterNameDiscoverer();

    private final AuditService auditService;

    public AuditAspect(AuditService auditService) {
        this.auditService = auditService;
    }

    @Around("@annotation(auditLog)")
    public Object audit(ProceedingJoinPoint pjp, AuditLog auditLog) throws Throwable {
        long startNanos = System.nanoTime();
        HttpServletRequest request = currentRequest().orElse(null);
        var meta = new AuditMeta(auditLog.module(), auditLog.action());
        if (request != null) {
            // 让全局异常处理器能为拦截器之后抛出的安全事件取到 module/action
            request.setAttribute(AuditMeta.ATTR, meta);
        }
        Method method = ((MethodSignature) pjp.getSignature()).getMethod();
        Object[] args = pjp.getArgs();

        Object result;
        try {
            result = pjp.proceed();
        } catch (BizException e) {
            ErrorCode ec = e.getErrorCode();
            if (!ec.isSecurityEvent()) {
                auditService.recordRequest(request, meta, AuditResult.FAIL, ec,
                        evalTarget(auditLog.target(), method, args), MaskUtils.maskParams(args),
                        elapsedMs(startNanos));
            }
            throw e;
        }

        String target = evalTarget(auditLog.target(), method, args);
        if (result instanceof Result<?> wrapped && wrapped.data() instanceof BatchResult batch) {
            target = String.format("共 %d 只，成功 %d、失败 %d", batch.total(), batch.success(), batch.failed());
        }
        auditService.recordRequest(request, meta, AuditResult.SUCCESS, null, target,
                MaskUtils.maskParams(args), elapsedMs(startNanos));
        return result;
    }

    /** SpEL 求值失败不影响业务，目标字段置空。 */
    private static String evalTarget(String expression, Method method, Object[] args) {
        if (expression == null || expression.isBlank()) {
            return null;
        }
        try {
            var context = new MethodBasedEvaluationContext(null, method, args, PARAMS);
            Object value = PARSER.parseExpression(expression).getValue(context);
            return value == null ? null : String.valueOf(value);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static long elapsedMs(long startNanos) {
        return (System.nanoTime() - startNanos) / 1_000_000;
    }

    private static Optional<HttpServletRequest> currentRequest() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            return Optional.of(attrs.getRequest());
        }
        return Optional.empty();
    }
}
