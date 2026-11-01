package com.sems.unit.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.user.entity.SysUser;
import com.sems.security.JwtService;
import com.sems.security.Role;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZoneId;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {

    private static final String SECRET = "unit-test-secret-key-0123456789abcdef";

    @Test
    void issuesAndParsesClaims() {
        var clock = new MutableClock(Instant.parse("2026-11-01T08:00:00Z"));
        var service = new JwtService(props(SECRET), clock);

        var issued = service.issue(user(7L, Role.STATION_ADMIN, 2L, 3));
        JwtService.TokenClaims claims = service.parse(issued.token());

        assertThat(issued.expiresIn()).isEqualTo(7200);
        assertThat(claims.userId()).isEqualTo(7L);
        assertThat(claims.role()).isEqualTo(Role.STATION_ADMIN);
        assertThat(claims.stationId()).isEqualTo(2L);
        assertThat(claims.tokenVersion()).isEqualTo(3);
        assertThat(claims.jti()).isNotBlank();
        assertThat(claims.expiresAt()).isEqualTo(clock.instant().plusSeconds(7200));
    }

    @Test
    void tamperedPayloadIsRejected() {
        var service = new JwtService(props(SECRET), new MutableClock(Instant.parse("2026-11-01T08:00:00Z")));
        String token = service.issue(user(7L, Role.USER, null, 0)).token();
        String[] parts = token.split("\\.");
        String forged = encode("{\"sub\":\"1\",\"role\":\"PLATFORM_ADMIN\",\"tv\":0,\"jti\":\"x\","
                + "\"exp\":4102444800}");
        String tampered = parts[0] + "." + forged + "." + parts[2];

        assertUnauthorized(service, tampered);
    }

    @Test
    void algNoneIsRejected() {
        var service = new JwtService(props(SECRET), new MutableClock(Instant.parse("2026-11-01T08:00:00Z")));
        String header = encode("{\"alg\":\"none\",\"typ\":\"JWT\"}");
        String payload = encode("{\"sub\":\"1\",\"role\":\"PLATFORM_ADMIN\",\"tv\":0,\"jti\":\"x\","
                + "\"exp\":4102444800}");

        assertUnauthorized(service, header + "." + payload + ".");
    }

    @Test
    void hs512TokenIsRejected() {
        // 64 字节密钥签发 HS512：即便签名有效，也因 alg 不是 HS256 被拒（SDS 7.1.2 要点 2）
        String longSecret = SECRET + SECRET;
        var key = Keys.hmacShaKeyFor(longSecret.getBytes(StandardCharsets.UTF_8));
        String token = Jwts.builder()
                .subject("1").claim("role", "USER").claim("tv", 0).id("x")
                .expiration(new java.util.Date(4102444800000L))
                .signWith(key, Jwts.SIG.HS512)
                .compact();
        var service = new JwtService(props(longSecret), new MutableClock(Instant.parse("2026-11-01T08:00:00Z")));

        assertUnauthorized(service, token);
    }

    @Test
    void expiredTokenIsRejected() {
        var clock = new MutableClock(Instant.parse("2026-11-01T08:00:00Z"));
        var service = new JwtService(props(SECRET), clock);
        String token = service.issue(user(7L, Role.USER, null, 0)).token();

        clock.advance(Duration.ofSeconds(7201));

        assertUnauthorized(service, token);
    }

    @Test
    void shortSecretFailsConstruction() {
        assertThatThrownBy(() -> new JwtService(props("too-short"), Clock.systemUTC()))
                .isInstanceOf(IllegalStateException.class);
    }

    private static void assertUnauthorized(JwtService service, String token) {
        assertThatThrownBy(() -> service.parse(token))
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    static SemsProperties props(String secret) {
        var jwt = new SemsProperties.Jwt();
        jwt.setSecret(secret);
        jwt.setTtl(Duration.ofHours(2));
        var props = new SemsProperties();
        props.setJwt(jwt);
        return props;
    }

    static SysUser user(Long id, Role role, Long stationId, int tokenVersion) {
        var user = new SysUser();
        user.setId(id);
        user.setRole(role.name());
        user.setStationId(stationId);
        user.setTokenVersion(tokenVersion);
        user.setStatus("ENABLED");
        return user;
    }

    private static String encode(String json) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    /** 可调时钟，用于验证过期。 */
    static final class MutableClock extends Clock {

        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
