package com.sems.integration;

import com.sems.integration.chain.ChainFixture;
import com.sems.security.JwtService;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Redis 真实断线（D-perf-01，基线 4.5）：本类独占一个 Redis 容器，断开后申领跳过闸门并快速成功，
 * 登出黑名单读取放行。共享容器不停止；本类上下文在类结束时关闭，不影响其他 IT。
 */
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class RedisOutageIT extends AbstractIT {

    private static final GenericContainer<?> OUTAGE_REDIS = new GenericContainer<>("redis:7")
            .withExposedPorts(6379);

    static {
        OUTAGE_REDIS.start();
    }

    /**
     * AbstractIT 的 host/port 与本类的 host/port 同名，超类方法的注册顺序优先，故改用 spring.data.redis.url：
     * Boot 对单机模式以 url 为准覆盖 host/port。
     */
    @DynamicPropertySource
    static void outageRedis(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.url",
                () -> "redis://" + OUTAGE_REDIS.getHost() + ":" + OUTAGE_REDIS.getMappedPort(6379));
    }

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JwtService jwtService;

    @AfterAll
    static void stopOutageRedis() {
        if (OUTAGE_REDIS.isRunning()) {
            OUTAGE_REDIS.stop();
        }
    }

    @Test
    void borrowSkipsGateAndSucceedsAfterRedisDisconnects() {
        // 守卫：连接工厂的实际端口必须是本类的独占容器，而不是 AbstractIT 的共享 Redis
        assertThat(((LettuceConnectionFactory) redis.getConnectionFactory()).getStandaloneConfiguration().getPort())
                .isEqualTo(OUTAGE_REDIS.getMappedPort(6379));

        ChainFixture f = new ChainFixture(jdbc, jwtService, rest);
        long station = f.station("ENABLED");
        f.bag(station, BagStatus.IDLE);
        f.bag(station, BagStatus.IDLE);
        String token = f.token(f.user(Role.USER, null));

        // 闸门开着：首次取袋按数据库空闲数（2）建键并预扣
        String first = f.bagCodes(station, BagStatus.IDLE).get(0);
        assertThat(borrow(first, token).getStatusCode().value()).isEqualTo(200);
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo("1");

        OUTAGE_REDIS.stop();

        String second = f.bagCodes(station, BagStatus.IDLE).get(0);
        long started = System.nanoTime();
        ResponseEntity<Map> response = borrow(second, token);
        long elapsedMillis = (System.nanoTime() - started) / 1_000_000;

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(ChainFixture.code(response.getBody())).isZero();
        assertThat(elapsedMillis).as("断线后申领耗时（毫秒）").isLessThan(5_000L);
        assertThat(f.status(second)).isEqualTo("DELIVERING");
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE borrow_station_id = ?", station)).isEqualTo(2);

        // 黑名单读取在 Redis 断线时放行：原令牌仍可访问受保护接口
        ResponseEntity<Map> me = exchange(HttpMethod.GET, "/api/v1/users/me", null, token);
        assertThat(me.getStatusCode().value()).isEqualTo(200);
        assertThat(ChainFixture.code(me.getBody())).isZero();
    }

    private ResponseEntity<Map> borrow(String bagCode, String token) {
        Map<String, Object> body = Map.of("bagCode", bagCode, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString());
        return exchange(HttpMethod.POST, "/api/v1/orders", body, token);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> exchange(HttpMethod method, String path, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        return rest.exchange(path, method, new HttpEntity<>(body, headers), Map.class);
    }
}
