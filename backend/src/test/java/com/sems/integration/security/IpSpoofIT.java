package com.sems.integration.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * IP 伪造（基线 10 章）：客户端 IP 只由 IpUtils 解析。
 * 直连非回环地址时忽略 X-Real-IP 与 X-Forwarded-For；来自回环代理时采信合法的 X-Real-IP；
 * X-Forwarded-For 任何情况下都不采信。通过登录审计的 ip 字段验证。
 * 直连 remoteAddr 需要 MockMvc 设置，故本类启用 MockMvc。
 */
@AutoConfigureMockMvc
class IpSpoofIT extends P4bIT {

    private static final String LOGIN = "/api/v1/auth/login";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void spoofedHeadersAreIgnoredWhenDirectlyConnected() throws Exception {
        String remote = "198.51.100.23";
        failedLogin(remote, "X-Real-IP", "203.0.113.9", "X-Forwarded-For", "203.0.113.10");

        assertThat(ChainFixture.await(() -> auditIpCount(remote) >= 1, 5_000)).isTrue();
        assertThat(auditIpCount("203.0.113.9")).isZero();
        assertThat(auditIpCount("203.0.113.10")).isZero();
    }

    @Test
    void realIpIsTrustedOnlyFromLoopbackProxy() throws Exception {
        failedLogin("127.0.0.1", "X-Real-IP", "203.0.113.21");

        assertThat(ChainFixture.await(() -> auditIpCount("203.0.113.21") >= 1, 5_000)).isTrue();
    }

    @Test
    void forwardedForIsNeverTrustedEvenFromLoopback() throws Exception {
        failedLogin("127.0.0.1", "X-Forwarded-For", "203.0.113.31");

        assertThat(ChainFixture.await(() -> auditIpCount("127.0.0.1") >= 1, 5_000)).isTrue();
        assertThat(auditIpCount("203.0.113.31")).isZero();
    }

    @Test
    void malformedRealIpFromProxyFallsBackToRemoteAddress() throws Exception {
        failedLogin("127.0.0.1", "X-Real-IP", "not-an-ip");

        assertThat(ChainFixture.await(() -> auditIpCount("127.0.0.1") >= 1, 5_000)).isTrue();
        assertThat(auditIpCount("not-an-ip")).isZero();
    }

    private int auditIpCount(String ip) {
        return f.count("SELECT COUNT(*) FROM audit_log WHERE request_uri = ? AND ip = ?", LOGIN, ip);
    }

    /** 以指定 remoteAddr 与请求头提交一次必然失败的登录（不存在的手机号，返回 1002）。 */
    private void failedLogin(String remoteAddr, String... headers) throws Exception {
        MvcResult captcha = mvc.perform(withHeaders(get("/api/v1/auth/captcha"), remoteAddr, headers))
                .andReturn();
        String captchaId = objectMapper.readTree(captcha.getResponse().getContentAsString())
                .path("data").path("captchaId").asText();
        String captchaCode = redis.opsForValue().get("sems:captcha:" + captchaId);

        String phone = "157" + String.format("%08d", ThreadLocalRandom.current().nextInt(100_000_000));
        Map<String, Object> body = Map.of("phone", phone, "password", "Wrong1234",
                "captchaId", captchaId, "captchaCode", captchaCode);
        MvcResult result = mvc.perform(withHeaders(post(LOGIN).contentType("application/json")
                        .content(objectMapper.writeValueAsString(body)), remoteAddr, headers))
                .andReturn();
        assertThat(objectMapper.readTree(result.getResponse().getContentAsString()).path("code").asInt())
                .isEqualTo(1002);
    }

    private static MockHttpServletRequestBuilder withHeaders(MockHttpServletRequestBuilder builder,
                                                             String remoteAddr, String... headers) {
        builder.with(request -> {
            request.setRemoteAddr(remoteAddr);
            return request;
        });
        for (int i = 0; i < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
        }
        return builder;
    }
}
