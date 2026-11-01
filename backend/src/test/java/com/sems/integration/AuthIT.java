package com.sems.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.message;
import static com.sems.integration.ApiSupport.token;
import static org.assertj.core.api.Assertions.assertThat;

class AuthIT extends AbstractIT {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
    }

    @Test
    void registerLoginMeLogoutAndOldTokenRejected() {
        String phone = "13600000001";
        assertThat(code(api.register(phone, ApiSupport.PASSWORD, "测试用户"))).isZero();
        assertThat(code(api.register(phone, ApiSupport.PASSWORD, "重复注册"))).isEqualTo(3003);

        Map<String, Object> login = api.login(phone, ApiSupport.PASSWORD);
        assertThat(code(login)).isZero();
        String token = token(login);

        Map<String, Object> me = api.get("/api/v1/users/me", token);
        assertThat(code(me)).isZero();
        assertThat(data(me).get("phone")).isEqualTo(phone);          // 本人资料完整手机号
        assertThat(data(me).get("role")).isEqualTo("USER");

        assertThat(code(api.post("/api/v1/auth/logout", null, token))).isZero();
        assertThat(code(api.get("/api/v1/users/me", token))).isEqualTo(1001);
    }

    @Test
    void wrongCaptchaReturns1004AndDoesNotCountAsPasswordFailure() {
        String phone = "13600000002";
        api.register(phone, ApiSupport.PASSWORD, "验证码用户");

        Map<String, Object> body = api.post("/api/v1/auth/login", Map.of(
                "phone", phone, "password", ApiSupport.PASSWORD,
                "captchaId", api.captcha()[0], "captchaCode", "ZZZZ"), null);

        assertThat(code(body)).isEqualTo(1004);
        assertThat(redis.opsForValue().get("sems:auth:fail:" + phone)).isNull();
    }

    @Test
    void fiveWrongPasswordsLockAccountEvenWithCorrectPassword() {
        String phone = "13600000003";
        api.register(phone, ApiSupport.PASSWORD, "锁定用户");

        for (int i = 0; i < 5; i++) {
            assertThat(code(api.login(phone, "Wrong0000"))).isEqualTo(1002);
        }
        assertThat(code(api.login(phone, ApiSupport.PASSWORD))).isEqualTo(1003);
        assertThat(redis.opsForValue().get("sems:auth:fail:" + phone)).isEqualTo("5");
    }

    @Test
    void loginRateLimitIsEnforcedByRedisScript() {
        // 登录 10 次/IP/分钟（C-14）；限流在最前，第 11 次即使验证码正确也返回 5001
        for (int i = 0; i < 10; i++) {
            api.login("13600009998", "Wrong0000");
        }

        assertThat(code(api.login("13600009998", "Wrong0000"))).isEqualTo(5001);
    }

    @Test
    void unknownUserAndWrongPasswordShareSameMessage() {
        api.register("13600000004", ApiSupport.PASSWORD, "存在用户");

        Map<String, Object> unknown = api.login("13600009999", ApiSupport.PASSWORD);
        Map<String, Object> wrong = api.login("13600000004", "Wrong0000");

        assertThat(code(unknown)).isEqualTo(1002);
        assertThat(code(wrong)).isEqualTo(1002);
        assertThat(message(unknown)).isEqualTo(message(wrong));
    }

    @Test
    void loginAuditIsWrittenAsyncWithMaskedParams() throws InterruptedException {
        String phone = "13600000005";
        api.register(phone, ApiSupport.PASSWORD, "审计用户");
        assertThat(code(api.login(phone, ApiSupport.PASSWORD))).isZero();

        Long userId = jdbc.queryForObject("SELECT id FROM sys_user WHERE phone = ?", Long.class, phone);
        Map<String, Object> row = waitForAudit(userId);

        assertThat(row).isNotNull();
        String params = (String) row.get("params_masked");
        assertThat(params).doesNotContain(ApiSupport.PASSWORD);
        assertThat(params).contains("******");
    }

    private Map<String, Object> waitForAudit(Long userId) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 3000;
        while (System.currentTimeMillis() < deadline) {
            var rows = jdbc.queryForList(
                    "SELECT params_masked FROM audit_log WHERE module = 'AUTH' AND action = 'LOGIN' "
                            + "AND result = 'SUCCESS' AND user_id = ?", userId);
            if (!rows.isEmpty()) {
                return rows.get(0);
            }
            Thread.sleep(100);
        }
        return null;
    }
}
