package com.sems.unit.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.audit.AuditEvent;
import com.sems.audit.AuditResult;
import com.sems.audit.AuditService;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.push.PushMessage;
import com.sems.push.SemsWebSocketHandler;
import com.sems.push.SessionRegistry;
import com.sems.push.WsHandshakeInterceptor;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import com.sems.security.TokenAuthenticator;
import com.sems.security.TokenAuthenticator.AuthenticatedUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ScheduledFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SemsWebSocketHandlerTest {

    private static final String AUTH_FRAME = "{\"type\":\"AUTH\",\"token\":\"good\"}";

    private TokenAuthenticator authenticator;
    private AuditService audit;
    private TaskScheduler scheduler;
    private SessionRegistry registry;
    private WebSocketSession session;
    private Map<String, Object> attributes;
    private SemsWebSocketHandler handler;

    @BeforeEach
    void setUp() {
        authenticator = mock(TokenAuthenticator.class);
        audit = mock(AuditService.class);
        scheduler = mock(TaskScheduler.class);
        doReturn(mock(ScheduledFuture.class)).when(scheduler).schedule(any(Runnable.class), any(Instant.class));
        registry = new SessionRegistry();
        session = mock(WebSocketSession.class);
        attributes = new HashMap<>();
        attributes.put(WsHandshakeInterceptor.ATTR_IP, "10.0.0.1");
        when(session.getId()).thenReturn("s1");
        when(session.isOpen()).thenReturn(true);
        when(session.getAttributes()).thenReturn(attributes);
        SemsProperties.Ws ws = new SemsProperties.Ws();
        ws.setAuthTimeoutSeconds(10);
        ws.setHeartbeatSeconds(30);
        Clock clock = Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai"));
        handler = new SemsWebSocketHandler(authenticator, registry, audit, new ObjectMapper(), scheduler, ws, clock);
        handler.afterConnectionEstablished(session);
    }

    private static AuthenticatedUser user(Role role, Long userId, Long stationId) {
        return new AuthenticatedUser(new LoginUser(userId, role, stationId, "jti", 1), false, 100);
    }

    private void authenticateAs(AuthenticatedUser auth) {
        when(authenticator.authenticate("good")).thenReturn(auth);
    }

    private CloseStatus closedWith() throws Exception {
        ArgumentCaptor<CloseStatus> captor = ArgumentCaptor.forClass(CloseStatus.class);
        verify(session).close(captor.capture());
        return captor.getValue();
    }

    private String sentPayloads() throws Exception {
        ArgumentCaptor<TextMessage> captor = ArgumentCaptor.forClass(TextMessage.class);
        verify(session, org.mockito.Mockito.atLeastOnce()).sendMessage(captor.capture());
        StringBuilder all = new StringBuilder();
        captor.getAllValues().forEach(m -> all.append(m.getPayload()));
        return all.toString();
    }

    @Test
    void firstFrameNotAuthClosesWith4401() throws Exception {
        handler.handleMessage(session, new TextMessage("{\"type\":\"PING\"}"));

        assertThat(closedWith().getCode()).isEqualTo(4401);
    }

    @Test
    void malformedFirstFrameClosesWith4401() throws Exception {
        handler.handleMessage(session, new TextMessage("not json"));

        assertThat(closedWith().getCode()).isEqualTo(4401);
    }

    @Test
    void failedAuthAuditsDeniedAndClosesWith4401() throws Exception {
        when(authenticator.authenticate("good")).thenThrow(new BizException(ErrorCode.ACCOUNT_DISABLED));

        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        assertThat(closedWith().getCode()).isEqualTo(4401);
        ArgumentCaptor<AuditEvent> event = ArgumentCaptor.forClass(AuditEvent.class);
        verify(audit).record(event.capture());
        assertThat(event.getValue().module()).isEqualTo("WS");
        assertThat(event.getValue().action()).isEqualTo("AUTH");
        assertThat(event.getValue().result()).isEqualTo(AuditResult.DENIED);
        assertThat(event.getValue().errorCode()).isEqualTo(ErrorCode.ACCOUNT_DISABLED.getCode());
        assertThat(event.getValue().ip()).isEqualTo("10.0.0.1");
    }

    @Test
    void stationAdminBindsStationChannelAndGetsAuthOk() throws Exception {
        authenticateAs(user(Role.STATION_ADMIN, 8L, 3L));

        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        assertThat(registry.of("station:3")).hasSize(1);
        assertThat(sentPayloads()).contains("AUTH_OK");
    }

    @Test
    void userBindsUserChannel() throws Exception {
        authenticateAs(user(Role.USER, 9L, null));

        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        assertThat(registry.of("user:9")).hasSize(1);
    }

    @Test
    void platformAdminBindsPlatformChannel() throws Exception {
        authenticateAs(user(Role.PLATFORM_ADMIN, 1L, null));

        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        assertThat(registry.of(PushMessage.PLATFORM_CHANNEL)).hasSize(1);
    }

    @Test
    void pingReturnsPongWhenTokenStillValid() throws Exception {
        authenticateAs(user(Role.PLATFORM_ADMIN, 1L, null));
        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        handler.handleMessage(session, new TextMessage("{\"type\":\"PING\"}"));

        assertThat(sentPayloads()).contains("PONG");
    }

    @Test
    void pingRecheckFailureClosesWith4401() throws Exception {
        when(authenticator.authenticate("good"))
                .thenReturn(user(Role.USER, 9L, null))
                .thenThrow(new BizException(ErrorCode.UNAUTHORIZED));
        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        handler.handleMessage(session, new TextMessage("{\"type\":\"PING\"}"));

        assertThat(closedWith().getCode()).isEqualTo(4401);
        verify(audit, times(1)).record(any(AuditEvent.class));
    }

    @Test
    void authTimeoutClosesUnauthenticatedSession() throws Exception {
        ArgumentCaptor<Runnable> tasks = ArgumentCaptor.forClass(Runnable.class);
        verify(scheduler).schedule(tasks.capture(), any(Instant.class));

        tasks.getValue().run();

        assertThat(closedWith().getCode()).isEqualTo(4401);
    }

    @Test
    void missingPingForTwoHeartbeatPeriodsClosesWithGoingAway() throws Exception {
        authenticateAs(user(Role.USER, 9L, null));
        handler.handleMessage(session, new TextMessage(AUTH_FRAME));
        ArgumentCaptor<Runnable> tasks = ArgumentCaptor.forClass(Runnable.class);
        verify(scheduler, org.mockito.Mockito.atLeast(2)).schedule(tasks.capture(), any(Instant.class));

        tasks.getAllValues().get(tasks.getAllValues().size() - 1).run();

        assertThat(closedWith().getCode()).isEqualTo(CloseStatus.GOING_AWAY.getCode());
    }

    @Test
    void closedSessionIsUnboundFromRegistry() throws Exception {
        authenticateAs(user(Role.PLATFORM_ADMIN, 1L, null));
        handler.handleMessage(session, new TextMessage(AUTH_FRAME));

        handler.afterConnectionClosed(session, CloseStatus.NORMAL);

        assertThat(registry.of(PushMessage.PLATFORM_CHANNEL)).isEmpty();
    }
}
