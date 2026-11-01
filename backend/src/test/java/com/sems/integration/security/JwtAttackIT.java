package com.sems.integration.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 令牌攻击（基线 10 章、7 章认证校验顺序）：篡改载荷、alg=none、过期、登出后重用、改密后旧令牌 → 1001；
 * 禁用账号的旧令牌 → 1005（优先于 1001）。1001 须写 DENIED 审计。
 */
class JwtAttackIT extends P4bIT {

    private static final String ME = "/api/v1/users/me";
    private static final String PASSWORD = "Passw0rd";

    @Autowired
    private ObjectMapper objectMapper;

    @Value("${sems.jwt.secret}")
    private String secret;

    @Test
    void tamperedPayloadIsRejectedWith1001AndAudited() throws Exception {
        String token = f.token(f.user(Role.USER, null));
        String[] parts = token.split("\\.");
        Map<String, Object> payload = objectMapper.readValue(decode(parts[1]), Map.class);
        payload.put("role", "PLATFORM_ADMIN");
        String forged = parts[0] + "." + encode(objectMapper.writeValueAsBytes(payload)) + "." + parts[2];

        int before = deniedAudit(1001, ME);
        assertThat(code(f.get(ME, forged))).isEqualTo(1001);
        assertThat(httpStatus(ME, forged)).isEqualTo(401);
        assertThat(ChainFixture.await(() -> deniedAudit(1001, ME) > before, 5_000)).isTrue();
    }

    @Test
    void algNoneTokenIsRejectedWith1001() throws Exception {
        String token = f.token(f.user(Role.USER, null));
        String[] parts = token.split("\\.");
        String header = encode("{\"alg\":\"none\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
        String unsigned = header + "." + parts[1] + ".";
        assertThat(code(f.get(ME, unsigned))).isEqualTo(1001);
        assertThat(code(f.get(ME, unsigned + "x"))).isEqualTo(1001);
    }

    @Test
    void expiredTokenWithValidSignatureIsRejectedWith1001() {
        long user = f.user(Role.USER, null);
        String expired = Jwts.builder()
                .subject(String.valueOf(user))
                .claim("role", Role.USER.name())
                .claim("tv", 0)
                .id("expired-" + user)
                .issuedAt(Date.from(Instant.now().minusSeconds(7200)))
                .expiration(Date.from(Instant.now().minusSeconds(60)))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256)
                .compact();
        assertThat(code(f.get(ME, expired))).isEqualTo(1001);
    }

    @Test
    void tokenIsRevokedAfterLogout() {
        long user = f.user(Role.USER, null);
        String phone = f.phoneOf(user);
        String token = (String) data(login(phone, PASSWORD)).get("token");
        assertThat(code(f.get(ME, token))).isZero();

        assertThat(code(f.post("/api/v1/auth/logout", Map.of(), token))).isZero();
        assertThat(code(f.get(ME, token))).isEqualTo(1001);
    }

    @Test
    void tokenIsInvalidatedByPasswordChange() {
        long user = f.user(Role.USER, null);
        String phone = f.phoneOf(user);
        String oldToken = (String) data(login(phone, PASSWORD)).get("token");
        assertThat(code(f.get(ME, oldToken))).isZero();

        assertThat(code(f.put("/api/v1/users/me/password",
                Map.of("oldPassword", PASSWORD, "newPassword", "Changed8x"), oldToken))).isZero();

        assertThat(code(f.get(ME, oldToken))).isEqualTo(1001);
        assertThat(code(login(phone, "Changed8x"))).isZero();
    }

    @Test
    void disabledAccountTokenGets1005NotGeneric1001() {
        long user = f.user(Role.USER, null);
        String token = f.token(user);
        assertThat(code(f.get(ME, token))).isZero();

        String platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        assertThat(code(f.put("/api/v1/users/" + user + "/status", Map.of("status", "DISABLED"), platform)))
                .isZero();

        assertThat(code(f.get(ME, token))).isEqualTo(1005);
        assertThat(httpStatus(ME, token)).isEqualTo(401);
    }

    private static String decode(String segment) {
        return new String(Base64.getUrlDecoder().decode(segment), StandardCharsets.UTF_8);
    }

    private static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
