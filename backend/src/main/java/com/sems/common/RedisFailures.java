package com.sems.common;

import io.lettuce.core.RedisCommandExecutionException;
import io.lettuce.core.RedisCommandTimeoutException;
import io.lettuce.core.RedisConnectionException;
import io.lettuce.core.RedisException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;

/**
 * Redis 不可用的统一判断（基线 4.5）：只有连接类异常与断线期间被拒绝的命令才允许降级。
 * 服务端回复的错误（如 Lua 脚本错误）与业务异常必须上抛，不得当作不可用吞掉。沿 cause 链查找。
 */
public final class RedisFailures {

    private RedisFailures() {
    }

    public static boolean isUnavailable(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof BizException || t instanceof RedisCommandExecutionException) {
                return false;
            }
            // REJECT_COMMANDS 断线时抛出的是未分类的 RedisException 本体，子类另有含义，只按精确类型匹配
            if (t instanceof RedisConnectionFailureException
                    || t instanceof QueryTimeoutException
                    || t instanceof RedisConnectionException
                    || t instanceof RedisCommandTimeoutException
                    || t.getClass() == RedisException.class) {
                return true;
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return false;
    }
}
