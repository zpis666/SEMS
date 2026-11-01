package com.sems.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * 登出黑名单（键 sems:auth:deny:{jti}，TTL = 令牌剩余有效期）。
 * 读取时 Redis 连接异常 fail-open（基线 4.5）：放行并 WARN，依靠短有效期兜底。
 */
@Slf4j
@Component
public class TokenBlacklist {

    static final String KEY_PREFIX = "sems:auth:deny:";

    private final StringRedisTemplate redis;

    public TokenBlacklist(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public void deny(String jti, long ttlSeconds) {
        if (ttlSeconds <= 0) {
            return;
        }
        redis.opsForValue().set(KEY_PREFIX + jti, "1", Duration.ofSeconds(ttlSeconds));
    }

    public boolean isDenied(String jti) {
        try {
            return Boolean.TRUE.equals(redis.hasKey(KEY_PREFIX + jti));
        } catch (RedisConnectionFailureException | QueryTimeoutException e) {
            log.warn("黑名单检查时 Redis 不可用，按放行处理：jti 前缀 {}", jti.substring(0, Math.min(8, jti.length())));
            return false;
        }
    }
}
