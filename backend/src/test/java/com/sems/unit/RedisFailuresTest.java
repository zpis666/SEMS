package com.sems.unit;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.RedisFailures;
import io.lettuce.core.RedisCommandExecutionException;
import io.lettuce.core.RedisCommandTimeoutException;
import io.lettuce.core.RedisConnectionException;
import io.lettuce.core.RedisException;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.RedisSystemException;

import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

class RedisFailuresTest {

    private static final String REJECTED = "Currently not connected. Commands are rejected.";

    @ParameterizedTest(name = "{0} 视为 Redis 不可用")
    @MethodSource("unavailableCases")
    void connectionClassFailuresAreUnavailable(String name, Throwable e) {
        assertThat(RedisFailures.isUnavailable(e)).isTrue();
    }

    @ParameterizedTest(name = "{0} 原样上抛")
    @MethodSource("notUnavailableCases")
    void serverRepliesAndBusinessErrorsAreNotUnavailable(String name, Throwable e) {
        assertThat(RedisFailures.isUnavailable(e)).isFalse();
    }

    static Stream<Arguments> unavailableCases() {
        return Stream.of(
                Arguments.of("Spring 连接失败", new RedisConnectionFailureException("down")),
                Arguments.of("Spring 查询超时", new QueryTimeoutException("timeout")),
                Arguments.of("Lettuce 连接异常", new RedisConnectionException("connect")),
                Arguments.of("Lettuce 命令超时", new RedisCommandTimeoutException("timeout")),
                Arguments.of("断线拒绝命令（普通 RedisException）", new RedisException(REJECTED)),
                Arguments.of("断线拒绝命令经 Spring 包装", new RedisSystemException("wrapped", new RedisException(REJECTED))),
                Arguments.of("连接失败经 Spring 包装", new RedisSystemException("wrapped", new RedisConnectionFailureException("down")))
        );
    }

    static Stream<Arguments> notUnavailableCases() {
        return Stream.of(
                Arguments.of("服务端错误回复", new RedisCommandExecutionException("ERR Error running script")),
                Arguments.of("服务端错误回复经 Spring 包装", new RedisSystemException("wrapped", new RedisCommandExecutionException("ERR"))),
                Arguments.of("业务异常", new BizException(ErrorCode.STOCK_INSUFFICIENT)),
                Arguments.of("数据库资源失败", new DataAccessResourceFailureException("mysql down")),
                Arguments.of("普通运行时异常", new IllegalStateException("bug"))
        );
    }
}
