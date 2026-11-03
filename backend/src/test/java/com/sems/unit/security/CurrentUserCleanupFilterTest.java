package com.sems.unit.security;

import com.sems.security.CurrentUser;
import com.sems.security.CurrentUserCleanupFilter;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CurrentUserCleanupFilterTest {

    private final CurrentUserCleanupFilter filter = new CurrentUserCleanupFilter();

    @AfterEach
    void tearDown() {
        CurrentUser.clear();
    }

    @Test
    void clearsCurrentUserWhenChainCompletesNormally() throws Exception {
        FilterChain chain = (req, res) -> CurrentUser.set(new LoginUser(9L, Role.USER, null, "jti", 0));

        filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/x"), new MockHttpServletResponse(), chain);

        assertThat(CurrentUser.get()).isNull();
    }

    @Test
    void clearsCurrentUserWhenChainThrows() {
        FilterChain chain = (req, res) -> {
            CurrentUser.set(new LoginUser(9L, Role.USER, null, "jti", 0));
            throw new IllegalStateException("模拟拦截器之后的异常");
        };

        assertThatThrownBy(() -> filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/x"),
                new MockHttpServletResponse(), chain))
                .isInstanceOf(IllegalStateException.class);
        assertThat(CurrentUser.get()).isNull();
    }
}
