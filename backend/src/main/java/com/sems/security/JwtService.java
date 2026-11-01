package com.sems.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.user.entity.SysUser;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

/** JWT 签发与解析（SDS 7.1.2）。固定 HS256，时间统一取注入的 Clock。 */
@Component
public class JwtService {

    private static final String ALG = "HS256";
    private static final int MIN_SECRET_BYTES = 32;   // C-17

    private final SecretKey key;
    private final Duration ttl;
    private final Clock clock;

    public JwtService(SemsProperties props, Clock clock) {
        byte[] raw = props.getJwt().getSecret().getBytes(StandardCharsets.UTF_8);
        if (raw.length < MIN_SECRET_BYTES) {
            // 启动失败（C-17）；SemsProperties 的校验也会先拦截，这里是直接构造时的兜底
            throw new IllegalStateException("JWT 密钥缺失或短于 32 字节");
        }
        this.key = Keys.hmacShaKeyFor(raw);
        this.ttl = props.getJwt().getTtl();
        this.clock = clock;
    }

    public IssuedToken issue(SysUser user) {
        Instant now = clock.instant();
        String token = Jwts.builder()
                .subject(String.valueOf(user.getId()))
                .claim("role", user.getRole())
                .claim("sid", user.getStationId())
                .claim("tv", user.getTokenVersion())
                .id(UUID.randomUUID().toString())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(ttl)))
                .signWith(key, Jwts.SIG.HS256)
                .compact();
        return new IssuedToken(token, ttl.toSeconds());
    }

    /** 篡改、过期、格式错误、alg 不是 HS256（含 none）一律 1001。 */
    public TokenClaims parse(String token) {
        try {
            Jws<Claims> jws = Jwts.parser()
                    .verifyWith(key)
                    .clock(() -> Date.from(clock.instant()))
                    .build()
                    .parseSignedClaims(token);
            if (!ALG.equals(jws.getHeader().getAlgorithm())) {
                throw new BizException(ErrorCode.UNAUTHORIZED);
            }
            return TokenClaims.of(jws.getPayload());
        } catch (JwtException | IllegalArgumentException e) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
    }

    /** 签发结果：令牌串与有效秒数。 */
    public record IssuedToken(String token, long expiresIn) {
    }

    /** 解析后的载荷。 */
    public record TokenClaims(Long userId, Role role, Long stationId, int tokenVersion, String jti,
                              Instant expiresAt) {

        static TokenClaims of(Claims claims) {
            try {
                return new TokenClaims(
                        Long.valueOf(claims.getSubject()),
                        Role.valueOf(claims.get("role", String.class)),
                        claims.get("sid") == null ? null : ((Number) claims.get("sid")).longValue(),
                        ((Number) claims.get("tv")).intValue(),
                        claims.getId(),
                        claims.getExpiration().toInstant());
            } catch (RuntimeException e) {
                // 缺字段或类型不对视为伪造
                throw new BizException(ErrorCode.UNAUTHORIZED);
            }
        }
    }
}
