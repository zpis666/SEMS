package com.sems.unit.security;

import com.sems.security.TokenBlacklist;
import io.lettuce.core.RedisCommandExecutionException;
import io.lettuce.core.RedisException;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.RedisSystemException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TokenBlacklistTest {

    @Test
    void denyWritesKeyWithTtl() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);

        new TokenBlacklist(redis).deny("jti-1", 120);

        verify(ops).set("sems:auth:deny:jti-1", "1", Duration.ofSeconds(120));
    }

    @Test
    void zeroTtlIsNotWritten() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);

        new TokenBlacklist(redis).deny("jti-1", 0);

        verify(redis, never()).opsForValue();
    }

    @Test
    void redisConnectionFailureFailsOpen() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(anyString())).thenThrow(new RedisConnectionFailureException("down"));

        assertThat(new TokenBlacklist(redis).isDenied("jti-1")).isFalse();
    }

    @Test
    void rejectedCommandWhileDisconnectedFailsOpen() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(anyString())).thenThrow(new RedisSystemException("断线",
                new RedisException("Currently not connected. Commands are rejected.")));

        assertThat(new TokenBlacklist(redis).isDenied("jti-1")).isFalse();
    }

    @Test
    void serverErrorReplyIsNotSwallowed() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(anyString())).thenThrow(new RedisSystemException("ERR",
                new RedisCommandExecutionException("ERR")));

        assertThatThrownBy(() -> new TokenBlacklist(redis).isDenied("jti-1"))
                .isInstanceOf(RedisSystemException.class);
    }

    @Test
    void deniedWhenKeyPresent() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(any())).thenReturn(true);

        assertThat(new TokenBlacklist(redis).isDenied("jti-1")).isTrue();
    }
}
