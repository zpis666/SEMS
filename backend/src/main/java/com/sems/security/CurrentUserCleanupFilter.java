package com.sems.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * 请求结束清理当前用户（D-SEC-01）。位于最外层，兜底拦截器未执行 afterCompletion 的路径
 * （preHandle 抛异常、非控制器请求等），避免 ThreadLocal 残留到同一工作线程的下一个请求。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CurrentUserCleanupFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        try {
            chain.doFilter(request, response);
        } finally {
            CurrentUser.clear();
        }
    }
}
