package com.sems.security;

import com.sems.audit.AuditLog;
import com.sems.audit.AuditMeta;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.security.TokenAuthenticator.AuthenticatedUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import java.util.Arrays;
import java.util.Set;

/**
 * 认证与权限拦截器（SDS 4.2 的 8 步，顺序不可调换）。
 * 失败抛 BizException，由 GlobalExceptionHandler 输出并审计，安全事件在那里写 DENIED。
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    static final String BEARER = "Bearer ";

    /** 须先改密时仍可访问的接口（方法 + 路由模式）。 */
    private static final Set<String> MUST_CHANGE_WHITELIST = Set.of(
            "PUT /api/v1/users/me/password",
            "POST /api/v1/auth/logout",
            "GET /api/v1/users/me");

    private final TokenAuthenticator authenticator;
    private final RateLimiter rateLimiter;

    public AuthInterceptor(TokenAuthenticator authenticator, RateLimiter rateLimiter) {
        this.authenticator = authenticator;
        this.rateLimiter = rateLimiter;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        // 0. 清除本线程残留的身份：上一请求在第 6~8 步抛异常时 afterCompletion 不会执行（D-SEC-01）
        CurrentUser.clear();
        // 1. 非控制器方法（静态资源、错误页）放行；记录耗时起点，并把 @AuditLog 交给安全事件审计
        if (!(handler instanceof HandlerMethod method)) {
            return true;
        }
        request.setAttribute(AuditMeta.START_ATTR, System.nanoTime());
        AuditLog auditLog = method.getMethodAnnotation(AuditLog.class);
        if (auditLog != null) {
            request.setAttribute(AuditMeta.ATTR, new AuditMeta(auditLog.module(), auditLog.action()));
        }
        RequireRole requireRole = resolveRequireRole(method);

        // 2. 默认拒绝：方法与类均无注解
        if (requireRole == null) {
            throw new BizException(ErrorCode.FORBIDDEN_ROLE);
        }
        // 3. 匿名接口放行
        if (requireRole.anonymous()) {
            return true;
        }

        // 4. 解析令牌（签名、alg、exp、黑名单）→ 1001
        // 5. 回源 sys_user：DISABLED → 1005；role/sid/tv 不一致 → 1001
        String token = bearerToken(request);
        AuthenticatedUser auth = authenticator.authenticate(token);
        // 认证通过即写入当前用户：第 6、7 步的 1006/2001 审计需要记录操作人（SDS 7.6.3）
        CurrentUser.set(auth.user());

        // 6. 须先改密：只放行白名单接口
        if (auth.mustChangePassword() && !isMustChangeWhitelisted(request)) {
            throw new BizException(ErrorCode.MUST_CHANGE_PASSWORD);
        }

        // 7. 角色校验
        if (!Arrays.asList(requireRole.value()).contains(auth.user().role())) {
            throw new BizException(ErrorCode.FORBIDDEN_ROLE);
        }

        // 8. 执行应用层限流（超限 5001）
        RateLimit rateLimit = method.getMethodAnnotation(RateLimit.class);
        if (rateLimit != null) {
            rateLimiter.checkRequest(rateLimit, request, auth.user());
        }
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler,
                                Exception ex) {
        CurrentUser.clear();
    }

    private static RequireRole resolveRequireRole(HandlerMethod method) {
        RequireRole onMethod = method.getMethodAnnotation(RequireRole.class);
        if (onMethod != null) {
            return onMethod;
        }
        return AnnotationUtils.findAnnotation(method.getBeanType(), RequireRole.class);
    }

    private static String bearerToken(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith(BEARER)) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        String token = header.substring(BEARER.length()).trim();
        if (token.isEmpty()) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        return token;
    }

    private static boolean isMustChangeWhitelisted(HttpServletRequest request) {
        Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String route = request.getMethod() + " " + (pattern == null ? request.getRequestURI() : pattern);
        return MUST_CHANGE_WHITELIST.contains(route);
    }
}
