package com.sems.integration;

import com.sems.audit.AuditLog;
import com.sems.security.RequireRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.method.HandlerMethod;

import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 接口注解覆盖（基线 10 节"垂直越权"、SDS 7.6）：每个端点都有权限声明；匿名接口集合固定；
 * 写接口（POST/PUT）都有 @AuditLog，仅 register/login/logout 由 AuthService 直接写审计。
 */
class ApiAnnotationCoverageIT extends AbstractIT {

    private static final int ENDPOINT_COUNT = 57;
    private static final Set<String> ANONYMOUS = Set.of("captcha", "register", "login", "health");
    private static final Set<String> SELF_AUDITED = Set.of("register", "login", "logout");

    @Autowired
    private RequestMappingHandlerMapping mapping;

    private Map<RequestMappingInfo, HandlerMethod> endpoints() {
        return mapping.getHandlerMethods().entrySet().stream()
                .filter(e -> e.getValue().getBeanType().getPackageName().startsWith("com.sems"))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    @Test
    void endpointCountMatchesBaseline() {
        assertThat(endpoints()).hasSize(ENDPOINT_COUNT);
    }

    @Test
    void everyEndpointDeclaresRequireRoleOnMethodOrClass() {
        Set<String> undeclared = new TreeSet<>();
        for (HandlerMethod method : endpoints().values()) {
            if (roleOf(method) == null) {
                undeclared.add(method.toString());
            }
        }
        assertThat(undeclared).isEmpty();
    }

    @Test
    void anonymousEndpointsAreExactlyTheBaselineSet() {
        Set<String> anonymous = new TreeSet<>();
        for (HandlerMethod method : endpoints().values()) {
            RequireRole role = roleOf(method);
            if (role != null && role.anonymous()) {
                anonymous.add(method.getMethod().getName());
            }
        }
        assertThat(anonymous).isEqualTo(new TreeSet<>(ANONYMOUS));
    }

    @Test
    void everyPostAndPutEndpointIsAuditedExceptSelfAudited() {
        Set<String> unaudited = new TreeSet<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> e : endpoints().entrySet()) {
            Set<RequestMethod> verbs = e.getKey().getMethodsCondition().getMethods();
            boolean writes = verbs.contains(RequestMethod.POST) || verbs.contains(RequestMethod.PUT);
            HandlerMethod method = e.getValue();
            if (writes && !SELF_AUDITED.contains(method.getMethod().getName())
                    && method.getMethodAnnotation(AuditLog.class) == null) {
                unaudited.add(method.toString());
            }
        }
        assertThat(unaudited).isEmpty();
    }

    private static RequireRole roleOf(HandlerMethod method) {
        RequireRole onMethod = method.getMethodAnnotation(RequireRole.class);
        return onMethod != null ? onMethod : AnnotationUtils.findAnnotation(method.getBeanType(), RequireRole.class);
    }
}
