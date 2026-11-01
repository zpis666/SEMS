package com.sems.push;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.stock.StockMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executor;

/**
 * 推送发送（SDS 7.3.4）。调用方在事务提交后调用；发送在独立线程池执行，不占用请求线程。
 */
@Slf4j
@Service
public class PushService {

    private final SessionRegistry sessions;
    private final StockMapper stockMapper;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final Executor pushExecutor;

    public PushService(SessionRegistry sessions, StockMapper stockMapper, ObjectMapper objectMapper, Clock clock,
                       @Qualifier("pushExecutor") Executor pushExecutor) {
        this.sessions = sessions;
        this.stockMapper = stockMapper;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.pushExecutor = pushExecutor;
    }

    public void publish(List<PushMessage> messages) {
        if (messages == null || messages.isEmpty()) {
            return;
        }
        List<PushMessage> batch = List.copyOf(messages);
        pushExecutor.execute(() -> deliver(batch));
    }

    /** 信封 {"type","data","ts"}（基线 6.1）。 */
    String envelope(String type, Map<String, Object> data) {
        return envelope(objectMapper, clock, type, data);
    }

    static String envelope(ObjectMapper objectMapper, Clock clock, String type, Map<String, Object> data) {
        try {
            return objectMapper.writeValueAsString(Map.of("type", type, "data", data, "ts", clock.millis()));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("推送信封序列化失败", e);
        }
    }

    void deliver(List<PushMessage> batch) {
        for (PushMessage message : batch) {
            try {
                if (PushMessage.STOCK_CHANGED.equals(message.type())) {
                    deliverStock(message);
                } else {
                    sendTo(message.channel(), message.type(), message.data());
                }
            } catch (RuntimeException e) {
                log.warn("推送失败 type={}", message.type(), e);
            }
        }
    }

    /** available 在发送时由 DB 计算，同时投递到站点频道与 platform。 */
    private void deliverStock(PushMessage message) {
        long stationId = ((Number) message.data().get("stationId")).longValue();
        Map<String, Object> data = Map.of("stationId", stationId, "available", stockMapper.countIdle(stationId));
        sendTo(PushMessage.stationChannel(stationId), PushMessage.STOCK_CHANGED, data);
        sendTo(PushMessage.PLATFORM_CHANNEL, PushMessage.STOCK_CHANGED, data);
    }

    private void sendTo(String channel, String type, Map<String, Object> data) {
        Set<WebSocketSession> targets = sessions.of(channel);
        if (targets.isEmpty()) {
            return;
        }
        String json = envelope(type, data);
        for (WebSocketSession session : targets) {
            if (!session.isOpen()) {
                sessions.unbind(session);
                continue;
            }
            try {
                session.sendMessage(new TextMessage(json));
            } catch (IOException | RuntimeException e) {
                log.debug("推送失败，移除会话 channel={}", channel, e);
                sessions.unbind(session);
            }
        }
    }
}
