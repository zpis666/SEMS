package com.sems.push;

import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** 频道到会话的登记（SDS 7.3.2）。仅单实例有效。 */
@Component
public class SessionRegistry {

    /** 发送时限与缓冲上限：慢客户端超出即被关闭，不拖慢推送线程。 */
    static final int SEND_TIME_LIMIT_MS = 5_000;
    static final int BUFFER_LIMIT_BYTES = 64 * 1024;

    private final Map<String, Set<WebSocketSession>> channels = new ConcurrentHashMap<>();

    /** 已是并发装饰器的会话直接登记，避免双层包装。 */
    public void bind(String channel, WebSocketSession session) {
        WebSocketSession safe = session instanceof ConcurrentWebSocketSessionDecorator
                ? session
                : new ConcurrentWebSocketSessionDecorator(session, SEND_TIME_LIMIT_MS, BUFFER_LIMIT_BYTES);
        channels.computeIfAbsent(channel, k -> ConcurrentHashMap.newKeySet()).add(safe);
    }

    public void unbind(WebSocketSession session) {
        channels.values().forEach(set -> set.removeIf(x -> Objects.equals(x.getId(), session.getId())));
    }

    public Set<WebSocketSession> of(String channel) {
        return channels.getOrDefault(channel, Set.of());
    }
}
