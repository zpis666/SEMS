package com.sems.push;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.audit.AuditEvent;
import com.sems.audit.AuditResult;
import com.sems.audit.AuditService;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.security.LoginUser;
import com.sems.security.TokenAuthenticator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ScheduledFuture;

/**
 * /ws 处理器（SDS 7.3.1、基线 6.1）。首帧 AUTH 鉴权后按身份绑定唯一频道；PING 复查令牌。
 * 鉴权失败与超时关闭码均为 4401（连接级信号，不进入业务错误码）。
 */
@Slf4j
public class SemsWebSocketHandler extends TextWebSocketHandler {

    static final CloseStatus UNAUTHORIZED = new CloseStatus(4401, "unauthorized");
    private static final String STATE_ATTR = "sems.ws.state";

    private final TokenAuthenticator authenticator;
    private final SessionRegistry sessions;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final TaskScheduler scheduler;
    private final SemsProperties.Ws ws;
    private final Clock clock;

    public SemsWebSocketHandler(TokenAuthenticator authenticator, SessionRegistry sessions, AuditService auditService,
                                ObjectMapper objectMapper, TaskScheduler scheduler, SemsProperties.Ws ws,
                                Clock clock) {
        this.authenticator = authenticator;
        this.sessions = sessions;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.scheduler = scheduler;
        this.ws = ws;
        this.clock = clock;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        ConnectionState state = new ConnectionState(
                new ConcurrentWebSocketSessionDecorator(session, SessionRegistry.SEND_TIME_LIMIT_MS,
                        SessionRegistry.BUFFER_LIMIT_BYTES));
        session.getAttributes().put(STATE_ATTR, state);
        // C-19：首帧鉴权超时
        Instant deadline = clock.instant().plusSeconds(ws.getAuthTimeoutSeconds());
        state.authTimer = scheduler.schedule(() -> {
            if (!state.authenticated) {
                closeQuietly(state, UNAUTHORIZED);
            }
        }, deadline);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        ConnectionState state = stateOf(session);
        if (state == null) {
            return;
        }
        String type = null;
        String token = null;
        try {
            JsonNode node = objectMapper.readTree(message.getPayload());
            type = node.path("type").textValue();
            token = node.path("token").textValue();
        } catch (JsonProcessingException e) {
            log.debug("WS 帧格式非法");
        }

        if (!state.authenticated) {
            if ("AUTH".equals(type)) {
                onAuth(session, state, token);
            } else {
                // 首帧非 AUTH（含非法 JSON）→ 4401
                closeQuietly(state, UNAUTHORIZED);
            }
            return;
        }
        if ("PING".equals(type)) {
            onPing(session, state);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        ConnectionState state = stateOf(session);
        if (state != null) {
            cancel(state.authTimer);
            cancel(state.heartbeatTimer);
        }
        sessions.unbind(session);
    }

    private void onAuth(WebSocketSession session, ConnectionState state, String token) {
        TokenAuthenticator.AuthenticatedUser auth;
        String channel;
        try {
            if (token == null || token.isBlank()) {
                throw new BizException(ErrorCode.UNAUTHORIZED);
            }
            auth = authenticator.authenticate(token);
            channel = channelOf(auth.user());
        } catch (RuntimeException e) {
            audit(session, e);
            closeQuietly(state, UNAUTHORIZED);
            return;
        }
        state.token = token;
        state.authenticated = true;
        cancel(state.authTimer);
        sessions.bind(channel, state.decorator);
        try {
            send(state, "AUTH_OK", Map.of());
        } catch (IOException e) {
            log.debug("AUTH_OK 发送失败", e);
            closeQuietly(state, UNAUTHORIZED);
            return;
        }
        armHeartbeat(state);
    }

    private void onPing(WebSocketSession session, ConnectionState state) {
        try {
            // 复查 exp、黑名单、status、token_version（SDS 7.3.1）
            authenticator.authenticate(state.token);
        } catch (RuntimeException e) {
            audit(session, e);
            closeQuietly(state, UNAUTHORIZED);
            return;
        }
        armHeartbeat(state);
        try {
            send(state, "PONG", Map.of());
        } catch (IOException e) {
            log.debug("PONG 发送失败", e);
            closeQuietly(state, UNAUTHORIZED);
        }
    }

    /** 连续两个心跳周期（C-19 × 2）无 PING 即 1001 关闭（SDS 7.3.1）。 */
    private void armHeartbeat(ConnectionState state) {
        cancel(state.heartbeatTimer);
        Instant deadline = clock.instant().plusSeconds(2L * ws.getHeartbeatSeconds());
        state.heartbeatTimer = scheduler.schedule(() -> closeQuietly(state, CloseStatus.GOING_AWAY), deadline);
    }

    /** 基线 6.1：USER → user:{id}；STATION_ADMIN → station:{sid}；PLATFORM_ADMIN → platform。 */
    static String channelOf(LoginUser user) {
        return switch (user.role()) {
            case USER -> PushMessage.userChannel(user.userId());
            case STATION_ADMIN -> PushMessage.stationChannel(user.stationId());
            case PLATFORM_ADMIN -> PushMessage.PLATFORM_CHANNEL;
        };
    }

    private void send(ConnectionState state, String type, Map<String, Object> data) throws IOException {
        state.decorator.sendMessage(new TextMessage(PushService.envelope(objectMapper, clock, type, data)));
    }

    private void audit(WebSocketSession session, Exception e) {
        ErrorCode code = e instanceof BizException biz ? biz.getErrorCode() : ErrorCode.UNAUTHORIZED;
        Object ip = session.getAttributes().get(WsHandshakeInterceptor.ATTR_IP);
        auditService.record(new AuditEvent(null, null, "WS", "AUTH", null, "GET", "/ws", null,
                AuditResult.DENIED, code.getCode(), ip == null ? null : ip.toString(), null, 0L));
    }

    private static void closeQuietly(ConnectionState state, CloseStatus status) {
        cancel(state.authTimer);
        cancel(state.heartbeatTimer);
        try {
            state.decorator.close(status);
        } catch (IOException e) {
            log.debug("关闭 WS 会话失败", e);
        }
    }

    private static void cancel(ScheduledFuture<?> timer) {
        if (timer != null) {
            timer.cancel(false);
        }
    }

    private static ConnectionState stateOf(WebSocketSession session) {
        return session.getAttributes().get(STATE_ATTR) instanceof ConnectionState state ? state : null;
    }

    private static final class ConnectionState {

        private final WebSocketSession decorator;
        private volatile boolean authenticated;
        private volatile String token;
        private volatile ScheduledFuture<?> authTimer;
        private volatile ScheduledFuture<?> heartbeatTimer;

        private ConnectionState(WebSocketSession decorator) {
            this.decorator = decorator;
        }
    }
}
