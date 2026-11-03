package com.sems.unit.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.security.RateLimiter;
import io.lettuce.core.RedisCommandExecutionException;
import io.lettuce.core.RedisException;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.RedisSystemException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RateLimiterTest {

    @Test
    void allowedWhenScriptReturnsOne() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any())).thenReturn(1L);

        assertThatCode(() -> limiter(redis).check("login", "10.0.0.1")).doesNotThrowAnyException();
    }

    @Test
    void deniedWhenScriptReturnsZeroAs5001() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any())).thenReturn(0L);

        assertThatThrownBy(() -> limiter(redis).check("login", "10.0.0.1"))
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode())
                        .isEqualTo(ErrorCode.TOO_MANY_REQUESTS));
    }

    @Test
    void redisConnectionFailureFailsOpen() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any()))
                .thenThrow(new RedisConnectionFailureException("down"));

        assertThatCode(() -> limiter(redis).check("login", "10.0.0.1")).doesNotThrowAnyException();
    }

    @Test
    void rejectedCommandWhileDisconnectedFailsOpen() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any()))
                .thenThrow(new RedisSystemException("断线",
                        new RedisException("Currently not connected. Commands are rejected.")));

        assertThatCode(() -> limiter(redis).check("login", "10.0.0.1")).doesNotThrowAnyException();
    }

    @Test
    void serverErrorReplyIsNotSwallowed() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any()))
                .thenThrow(new RedisSystemException("ERR", new RedisCommandExecutionException("ERR")));

        assertThatThrownBy(() -> limiter(redis).check("login", "10.0.0.1"))
                .isInstanceOf(RedisSystemException.class);
    }

    @Test
    void usesKeyPrefixAndScopeKey() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any())).thenReturn(1L);

        limiter(redis).check("scan", "42");

        org.mockito.Mockito.verify(redis).execute(any(RedisScript.class),
                org.mockito.ArgumentMatchers.eq(List.of("sems:rate:scan:42")), any(), any());
    }

    @Test
    void unknownScopeIsRejected() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);

        assertThatThrownBy(() -> limiter(redis).check("nope", "x")).isInstanceOf(IllegalArgumentException.class);
    }

    private static RateLimiter limiter(StringRedisTemplate redis) {
        var props = new SemsProperties();
        var rate = new SemsProperties.Rate();
        rate.setLoginPerIp(10);
        rate.setCaptchaPerIp(20);
        rate.setBorrowPerUser(20);
        rate.setScanPerUser(60);
        props.setRate(rate);
        return new RateLimiter(redis, props);
    }
}
