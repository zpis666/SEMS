package com.sems.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.IpUtils;
import com.sems.config.SemsProperties;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * 固定窗口限流（SDS 9.8，键 sems:rate:{scope}:{key}，窗口 60 秒）。
 * 上限取 sems.rate.*（C-14）；Redis 连接异常放行并 WARN，不因限流组件故障拒绝业务。
 */
@Slf4j
@Component
public class RateLimiter {

    static final String KEY_PREFIX = "sems:rate:";
    static final int WINDOW_SECONDS = 60;

    private final StringRedisTemplate redis;
    private final SemsProperties.Rate rates;
    private final DefaultRedisScript<Long> script;

    public RateLimiter(StringRedisTemplate redis, SemsProperties props) {
        this.redis = redis;
        this.rates = props.getRate();
        this.script = new DefaultRedisScript<>();
        this.script.setLocation(new ClassPathResource("lua/rate_limit.lua"));
        this.script.setResultType(Long.class);
    }

    /** 超限抛 5001。 */
    public void check(String scope, String key) {
        int limit = limitOf(scope);
        Long allowed;
        try {
            allowed = redis.execute(script, List.of(KEY_PREFIX + scope + ":" + key),
                    String.valueOf(limit), String.valueOf(WINDOW_SECONDS));
        } catch (RedisConnectionFailureException | QueryTimeoutException e) {
            log.warn("限流时 Redis 不可用，放行：scope={}", scope);
            return;
        }
        if (allowed != null && allowed == 0L) {
            throw new BizException(ErrorCode.TOO_MANY_REQUESTS);
        }
    }

    /** 拦截器第 8 步：按注解的维度取键。 */
    public void checkRequest(RateLimit rateLimit, HttpServletRequest request, LoginUser user) {
        String key = switch (rateLimit.key()) {
            case IP -> IpUtils.clientIp(request);
            case USER -> String.valueOf(user.userId());
        };
        check(rateLimit.scope(), key);
    }

    private int limitOf(String scope) {
        return switch (scope) {
            case "login" -> rates.getLoginPerIp();
            case "captcha" -> rates.getCaptchaPerIp();
            case "borrow" -> rates.getBorrowPerUser();
            case "scan" -> rates.getScanPerUser();
            default -> throw new IllegalArgumentException("未知限流 scope：" + scope);
        };
    }
}
