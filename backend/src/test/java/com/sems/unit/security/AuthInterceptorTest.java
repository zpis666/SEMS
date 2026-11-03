package com.sems.unit.security;

import com.sems.audit.AuditLog;
import com.sems.audit.AuditMeta;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.security.AuthInterceptor;
import com.sems.security.CurrentUser;
import com.sems.security.LoginUser;
import com.sems.security.RateLimit;
import com.sems.security.RateLimiter;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import com.sems.security.TokenAuthenticator;
import com.sems.security.TokenAuthenticator.AuthenticatedUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerMapping;

import java.lang.reflect.Method;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthInterceptorTest {

    private TokenAuthenticator authenticator;
    private RateLimiter rateLimiter;
    private AuthInterceptor interceptor;

    @BeforeEach
    void setUp() {
        authenticator = mock(TokenAuthenticator.class);
        rateLimiter = mock(RateLimiter.class);
        interceptor = new AuthInterceptor(authenticator, rateLimiter);
    }

    @AfterEach
    void tearDown() {
        CurrentUser.clear();
    }

    @Test
    void nonHandlerMethodPassesThrough() throws Exception {
        assertThat(interceptor.preHandle(request("GET", "/api/x", null), response(), "static")).isTrue();
    }

    @Test
    void missingAnnotationIsDeniedAs2001() throws Exception {
        var request = request("GET", "/api/v1/none", "Bearer t");

        assertCode(() -> interceptor.preHandle(request, response(), handler("noAnnotation")), ErrorCode.FORBIDDEN_ROLE);
        verify(authenticator, never()).authenticate(anyString());
    }

    @Test
    void anonymousEndpointPassesWithoutToken() throws Exception {
        assertThat(interceptor.preHandle(request("POST", "/api/v1/auth/login", null), response(),
                handler("anonymous"))).isTrue();
        verify(authenticator, never()).authenticate(anyString());
    }

    @Test
    void missingBearerIsUnauthorized() throws Exception {
        var request = request("GET", "/api/v1/x", null);

        assertCode(() -> interceptor.preHandle(request, response(), handler("anyRole")), ErrorCode.UNAUTHORIZED);
    }

    @Test
    void staleCurrentUserIsClearedBeforeAnonymousDenial() throws Exception {
        CurrentUser.set(new LoginUser(7L, Role.STATION_ADMIN, 3L, "stale", 0));
        var request = request("GET", "/api/v1/x", null);

        assertCode(() -> interceptor.preHandle(request, response(), handler("anyRole")), ErrorCode.UNAUTHORIZED);
        assertThat(CurrentUser.get()).isNull();
    }

    @Test
    void mustChangePasswordBlocksNonWhitelistedRoute() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.PLATFORM_ADMIN, true));
        var request = request("GET", "/api/v1/users", "Bearer t");
        request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/api/v1/users");

        assertCode(() -> interceptor.preHandle(request, response(), handler("platform")),
                ErrorCode.MUST_CHANGE_PASSWORD);
    }

    @Test
    void mustChangePasswordAllowsWhitelistedRoute() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.USER, true));
        var request = request("GET", "/api/v1/users/me", "Bearer t");
        request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/api/v1/users/me");

        assertThat(interceptor.preHandle(request, response(), handler("anyRole"))).isTrue();
        assertThat(CurrentUser.get()).isNotNull();
    }

    @Test
    void wrongRoleIsDeniedAs2001() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.USER, false));
        var request = request("GET", "/api/v1/users", "Bearer t");

        assertCode(() -> interceptor.preHandle(request, response(), handler("platform")), ErrorCode.FORBIDDEN_ROLE);
    }

    @Test
    void successSetsCurrentUserAndAfterCompletionClearsIt() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.PLATFORM_ADMIN, false));
        var request = request("GET", "/api/v1/users", "Bearer t");
        var response = response();

        assertThat(interceptor.preHandle(request, response, handler("platform"))).isTrue();
        assertThat(CurrentUser.require().userId()).isEqualTo(9L);

        interceptor.afterCompletion(request, response, handler("platform"), null);
        assertThat(CurrentUser.get()).isNull();
    }

    @Test
    void auditAnnotationIsCopiedToRequestAttribute() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.PLATFORM_ADMIN, false));
        var request = request("POST", "/api/v1/x", "Bearer t");

        interceptor.preHandle(request, response(), handler("audited"));

        var meta = (AuditMeta) request.getAttribute(AuditMeta.ATTR);
        assertThat(meta.module()).isEqualTo("USER");
        assertThat(meta.action()).isEqualTo("CREATE");
    }

    @Test
    void rateLimitIsCheckedAfterAuthentication() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.PLATFORM_ADMIN, false));
        var request = request("POST", "/api/v1/x", "Bearer t");

        interceptor.preHandle(request, response(), handler("limited"));

        verify(rateLimiter).checkRequest(any(RateLimit.class), any(), any(LoginUser.class));
    }

    @Test
    void classLevelAnnotationIsUsedWhenMethodHasNone() throws Exception {
        when(authenticator.authenticate("t")).thenReturn(auth(Role.USER, false));
        var request = request("GET", "/api/v1/classlevel", "Bearer t");

        assertThat(interceptor.preHandle(request, response(), classHandler("plain"))).isTrue();
    }

    private static AuthenticatedUser auth(Role role, boolean mustChange) {
        return new AuthenticatedUser(new LoginUser(9L, role, null, "jti", 0), mustChange, 100);
    }

    private static MockHttpServletRequest request(String method, String uri, String authorization) {
        var request = new MockHttpServletRequest(method, uri);
        if (authorization != null) {
            request.addHeader("Authorization", authorization);
        }
        return request;
    }

    private static MockHttpServletResponse response() {
        return new MockHttpServletResponse();
    }

    private static HandlerMethod handler(String name) throws NoSuchMethodException {
        var sample = new Sample();
        Method method = Sample.class.getMethod(name);
        return new HandlerMethod(sample, method);
    }

    private static HandlerMethod classHandler(String name) throws NoSuchMethodException {
        return new HandlerMethod(new ClassLevel(), ClassLevel.class.getMethod(name));
    }

    private static void assertCode(ThrowingCall call, ErrorCode expected) {
        assertThatThrownBy(call::run)
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode()).isEqualTo(expected));
    }

    @FunctionalInterface
    interface ThrowingCall {
        void run() throws Exception;
    }

    static class Sample {

        public void noAnnotation() {
        }

        @RequireRole(anonymous = true)
        public void anonymous() {
        }

        @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
        public void anyRole() {
        }

        @RequireRole(Role.PLATFORM_ADMIN)
        public void platform() {
        }

        @RequireRole(Role.PLATFORM_ADMIN)
        @AuditLog(module = "USER", action = "CREATE")
        public void audited() {
        }

        @RequireRole(Role.PLATFORM_ADMIN)
        @RateLimit(scope = "login", key = RateLimit.Key.IP)
        public void limited() {
        }
    }

    @RequireRole(Role.USER)
    static class ClassLevel {

        public void plain() {
        }
    }
}
