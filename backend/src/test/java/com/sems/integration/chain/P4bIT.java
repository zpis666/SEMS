package com.sems.integration.chain;

import com.sems.integration.AbstractIT;
import com.sems.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

/**
 * P4-B 集成测试基类：提供数据夹具与 HTTP 辅助，每个用例前清空 Redis（限流与库存键）。
 * 不清表；数据依赖随机后缀与增量断言。
 */
public abstract class P4bIT extends AbstractIT {

    @Autowired
    protected TestRestTemplate rest;

    @Autowired
    protected StringRedisTemplate redis;

    @Autowired
    protected JdbcTemplate jdbc;

    @Autowired
    protected JwtService jwtService;

    protected ChainFixture f;

    @BeforeEach
    protected void p4bSetUp() {
        redis.execute((RedisCallback<Object>) connection -> {
            connection.serverCommands().flushDb();
            return null;
        });
        f = new ChainFixture(jdbc, jwtService, rest);
    }

    /** 走真实登录：取验证码（答案从 Redis 读出，测试专用）后提交登录。 */
    protected Map<String, Object> login(String phone, String password) {
        Map<String, Object> captcha = f.get("/api/v1/auth/captcha", null);
        String captchaId = (String) ChainFixture.data(captcha).get("captchaId");
        String captchaCode = redis.opsForValue().get("sems:captcha:" + captchaId);
        return f.post("/api/v1/auth/login", Map.of("phone", phone, "password", password,
                "captchaId", captchaId, "captchaCode", captchaCode), null);
    }

    /** 返回 HTTP 状态码（业务码见响应体）。 */
    protected int httpStatus(String path, String token) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), Map.class).getStatusCode().value();
    }

    /** 审计写入是异步的：等待满足条件的记录出现。 */
    protected int deniedAudit(int errorCode, String uri) {
        return f.count("SELECT COUNT(*) FROM audit_log WHERE result = 'DENIED' AND error_code = ? AND request_uri = ?",
                errorCode, uri);
    }

    protected String stockKey(long stationId) {
        return "sems:stock:" + stationId;
    }

    protected String redisStock(long stationId) {
        return redis.opsForValue().get(stockKey(stationId));
    }
}
