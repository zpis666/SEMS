package com.sems.integration;

import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/** IT 公共 HTTP 辅助：统一响应解析、验证码取答案（测试专用，直接读 Redis）。 */
final class ApiSupport {

    static final String SEED_PASSWORD = "Sems@2026";
    static final String PASSWORD = "Passw0rd";

    private final TestRestTemplate rest;
    private final StringRedisTemplate redis;

    ApiSupport(TestRestTemplate rest, StringRedisTemplate redis) {
        this.rest = rest;
        this.redis = redis;
    }

    /** 每个用例前清空 Redis，避免限流计数与失败计数跨用例影响。 */
    void flushRedis() {
        redis.execute((RedisCallback<Object>) connection -> {
            connection.serverCommands().flushDb();
            return null;
        });
    }

    Map<String, Object> get(String path, String token) {
        return call(HttpMethod.GET, path, null, token);
    }

    Map<String, Object> post(String path, Object body, String token) {
        return call(HttpMethod.POST, path, body, token);
    }

    Map<String, Object> put(String path, Object body, String token) {
        return call(HttpMethod.PUT, path, body, token);
    }

    Map<String, Object> call(HttpMethod method, String path, Object body, String token) {
        var headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        ResponseEntity<Map> response = rest.exchange(path, method, new HttpEntity<>(body, headers), Map.class);
        return response.getBody();
    }

    /** 取一枚验证码并从 Redis 读出答案。 */
    String[] captcha() {
        Map<String, Object> body = get("/api/v1/auth/captcha", null);
        String id = (String) data(body).get("captchaId");
        String code = redis.opsForValue().get("sems:captcha:" + id);
        return new String[]{id, code};
    }

    Map<String, Object> register(String phone, String password, String nickname) {
        String[] captcha = captcha();
        return post("/api/v1/auth/register", Map.of(
                "phone", phone,
                "password", password,
                "nickname", nickname,
                "captchaId", captcha[0],
                "captchaCode", captcha[1]), null);
    }

    Map<String, Object> login(String phone, String password) {
        String[] captcha = captcha();
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("phone", phone);
        req.put("password", password);
        req.put("captchaId", captcha[0]);
        req.put("captchaCode", captcha[1]);
        return post("/api/v1/auth/login", req, null);
    }

    static int code(Map<String, Object> body) {
        return (Integer) body.get("code");
    }

    static String message(Map<String, Object> body) {
        return (String) body.get("message");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> data(Map<String, Object> body) {
        Object data = body.get("data");
        return data == null ? new HashMap<>() : (Map<String, Object>) data;
    }

    static String token(Map<String, Object> loginBody) {
        return (String) data(loginBody).get("token");
    }

    static long userId(Map<String, Object> loginBody) {
        return ((Number) ((Map<?, ?>) data(loginBody).get("user")).get("id")).longValue();
    }
}
