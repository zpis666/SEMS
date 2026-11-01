package com.sems.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.audit.AuditService;
import com.sems.push.SemsWebSocketHandler;
import com.sems.push.SessionRegistry;
import com.sems.push.WsHandshakeInterceptor;
import com.sems.security.TokenAuthenticator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

import java.time.Clock;

/** 原生 WebSocket 端点 /ws（基线 6.1），不用 STOCK 与 SockJS。 */
@Slf4j
@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final ObjectProvider<TokenAuthenticator> authenticator;
    private final SessionRegistry sessions;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final TaskScheduler scheduler;
    private final SemsProperties props;
    private final Clock clock;

    public WebSocketConfig(ObjectProvider<TokenAuthenticator> authenticator, SessionRegistry sessions,
                           AuditService auditService, ObjectMapper objectMapper, TaskScheduler scheduler,
                           SemsProperties props, Clock clock) {
        this.authenticator = authenticator;
        this.sessions = sessions;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.scheduler = scheduler;
        this.props = props;
        this.clock = clock;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        TokenAuthenticator auth = authenticator.getIfAvailable();
        if (auth == null) {
            // 无认证实现时不开放 /ws（失败关闭），应用仍可启动
            log.error("未找到 TokenAuthenticator 实现，/ws 端点未注册");
            return;
        }
        registry.addHandler(new SemsWebSocketHandler(auth, sessions, auditService, objectMapper, scheduler,
                        props.getWs(), clock), "/ws")
                .addInterceptors(new WsHandshakeInterceptor())
                // TODO 部署时收紧为正式域名（SDS 7.3.6）
                .setAllowedOrigins("*");
    }
}
