package com.sems.unit.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.push.PushMessage;
import com.sems.push.PushService;
import com.sems.push.SessionRegistry;
import com.sems.stock.StockMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PushServiceTest {

    private SessionRegistry registry;
    private StockMapper stockMapper;
    private PushService service;

    @BeforeEach
    void setUp() {
        registry = new SessionRegistry();
        stockMapper = mock(StockMapper.class);
        Clock clock = Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai"));
        service = new PushService(registry, stockMapper, new ObjectMapper(), clock, Runnable::run);
    }

    private static WebSocketSession session(String id) {
        WebSocketSession session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn(id);
        when(session.isOpen()).thenReturn(true);
        return session;
    }

    @Test
    void stockChangedGoesToStationAndPlatformWithDbAvailable() throws IOException {
        WebSocketSession station = session("s1");
        WebSocketSession platform = session("s2");
        registry.bind("station:3", station);
        registry.bind(PushMessage.PLATFORM_CHANNEL, platform);
        when(stockMapper.countIdle(3L)).thenReturn(4L);

        service.publish(List.of(PushMessage.stockChanged(3L)));

        verify(station).sendMessage(argThat(hasEnvelope("STOCK_CHANGED", "\"available\":4")));
        verify(platform).sendMessage(argThat(hasEnvelope("STOCK_CHANGED", "\"available\":4")));
    }

    @Test
    void orderChangedGoesToUserChannel() throws IOException {
        WebSocketSession user = session("s1");
        registry.bind("user:9", user);

        service.publish(List.of(PushMessage.orderChanged(9L, "OD1", "IN_USE", "SJB-M-2611-00001-5")));

        verify(user).sendMessage(argThat(hasEnvelope("ORDER_CHANGED", "\"orderNo\":\"OD1\"")));
    }

    @Test
    void failedSendRemovesSessionFromChannel() throws IOException {
        WebSocketSession broken = session("s1");
        doThrow(new IOException("gone")).when(broken).sendMessage(any(TextMessage.class));
        registry.bind(PushMessage.PLATFORM_CHANNEL, broken);

        service.publish(List.of(PushMessage.dashboardChanged()));

        assertThat(registry.of(PushMessage.PLATFORM_CHANNEL)).isEmpty();
    }

    @Test
    void emptyBatchIsNoOp() {
        service.publish(List.of());
        service.publish(null);

        verify(stockMapper, org.mockito.Mockito.never()).countIdle(anyLong());
    }

    private static org.mockito.ArgumentMatcher<TextMessage> hasEnvelope(String type, String fragment) {
        return message -> message != null
                && message.getPayload().contains("\"type\":\"" + type + "\"")
                && message.getPayload().contains(fragment)
                && message.getPayload().contains("\"ts\":");
    }
}
