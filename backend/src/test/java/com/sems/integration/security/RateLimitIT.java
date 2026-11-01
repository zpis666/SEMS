package com.sems.integration.security;

import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 应用层限流（C-14）：同一 IP 每分钟登录 10 次，第 11 次返回 5001（HTTP 429）。
 * 失败登录使用互不相同的不存在手机号，避免触发 C-10 的账号锁定干扰判断。
 */
class RateLimitIT extends P4bIT {

    private static final int LOGIN_PER_IP = 10;

    @Test
    void eleventhLoginWithinOneMinuteFromSameIpIsRejectedWith5001() {
        for (int i = 0; i < LOGIN_PER_IP; i++) {
            ResponseEntity<Map> response = attemptLogin();
            assertThat(code(response.getBody())).as("第 %d 次登录", i + 1).isEqualTo(1002);
        }

        ResponseEntity<Map> limited = attemptLogin();
        assertThat(limited.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(code(limited.getBody())).isEqualTo(5001);
    }

    /** 取验证码后提交一次失败登录，返回原始响应（含 HTTP 状态）。 */
    @SuppressWarnings("unchecked")
    private ResponseEntity<Map> attemptLogin() {
        Map<String, Object> captcha = f.get("/api/v1/auth/captcha", null);
        String captchaId = (String) ChainFixture.data(captcha).get("captchaId");
        String captchaCode = redis.opsForValue().get("sems:captcha:" + captchaId);
        String phone = "156" + String.format("%08d", ThreadLocalRandom.current().nextInt(100_000_000));

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        Map<String, Object> body = Map.of("phone", phone, "password", "Wrong1234",
                "captchaId", captchaId, "captchaCode", captchaCode);
        return rest.exchange("/api/v1/auth/login", org.springframework.http.HttpMethod.POST,
                new HttpEntity<>(body, headers), Map.class);
    }
}
