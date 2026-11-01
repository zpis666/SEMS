package com.sems.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static org.assertj.core.api.Assertions.assertThat;

class StationIT extends AbstractIT {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;
    private String platform;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        String phone = P3aFixtures.insertUser(jdbc, Role.PLATFORM_ADMIN, null);
        platform = token(api.login(phone, ApiSupport.PASSWORD));
    }

    @Test
    void platformCreatesAndUpdatesStationAndRejectsDuplicates() {
        int n = P3aFixtures.next();
        Map<String, Object> created = api.post("/api/v1/stations", Map.of(
                "stationCode", "CT" + n, "name", "创建站" + n, "address", "某路 1 号", "warnThreshold", 2), platform);
        assertThat(code(created)).isZero();
        long id = ((Number) data(created).get("id")).longValue();
        assertThat(((Number) data(created).get("available")).longValue()).isZero();

        Map<String, Object> dup = api.post("/api/v1/stations", Map.of(
                "stationCode", "CT" + n, "name", "另一名" + n, "address", "某路 2 号", "warnThreshold", 2), platform);
        assertThat(code(dup)).isEqualTo(3003);

        Map<String, Object> updated = api.put("/api/v1/stations/" + id, Map.of(
                "stationCode", "CT" + n, "name", "改名站" + n, "address", "某路 3 号", "warnThreshold", 5), platform);
        assertThat(code(updated)).isZero();
        assertThat(data(updated).get("name")).isEqualTo("改名站" + n);
    }

    @Test
    void nonPlatformCannotCreateStation() {
        String stationAdmin = token(api.login(P3aFixtures.insertUser(jdbc,
                Role.STATION_ADMIN, P3aFixtures.insertStation(jdbc, 0)), ApiSupport.PASSWORD));
        Map<String, Object> resp = api.post("/api/v1/stations", Map.of(
                "stationCode", "NO" + P3aFixtures.next(), "name", "越权" + P3aFixtures.next(),
                "address", "x", "warnThreshold", 0), stationAdmin);
        assertThat(code(resp)).isEqualTo(2001);
    }

    @Test
    void disableIsBlockedWhileOpenBagsExist() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);

        assertThat(code(api.put("/api/v1/stations/" + sid + "/status", Map.of("status", "DISABLED"), platform)))
                .isEqualTo(4011);

        jdbc.update("UPDATE bag SET status = 'SCRAPPED' WHERE bag_code = ?", bag);
        assertThat(code(api.put("/api/v1/stations/" + sid + "/status", Map.of("status", "DISABLED"), platform)))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT status FROM station WHERE id = ?", String.class, sid))
                .isEqualTo("DISABLED");
    }

    @Test
    void userSeesOnlyEnabledStations() {
        long enabled = P3aFixtures.insertStation(jdbc, 0);
        long disabled = P3aFixtures.insertStation(jdbc, 0);
        jdbc.update("UPDATE station SET status = 'DISABLED' WHERE id = ?", disabled);
        String user = token(api.login(P3aFixtures.insertUser(jdbc, Role.USER, null),
                ApiSupport.PASSWORD));

        Map<String, Object> body = api.get("/api/v1/stations", user);
        assertThat(code(body)).isZero();
        List<Long> ids = ((List<Map<String, Object>>) body.get("data")).stream()
                .map(s -> ((Number) s.get("id")).longValue()).toList();
        assertThat(ids).contains(enabled).doesNotContain(disabled);
    }

    @Test
    void inventoryCountsAllStatusesAndIsScopedToOwnStation() {
        long sid = P3aFixtures.insertStation(jdbc, 3);
        long other = P3aFixtures.insertStation(jdbc, 3);
        P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        P3aFixtures.insertBag(jdbc, sid, BagStatus.DELIVERING);
        String own = token(api.login(P3aFixtures.insertUser(jdbc,
                Role.STATION_ADMIN, sid), ApiSupport.PASSWORD));
        String foreign = token(api.login(P3aFixtures.insertUser(jdbc,
                Role.STATION_ADMIN, other), ApiSupport.PASSWORD));

        Map<String, Object> inv = api.get("/api/v1/stations/" + sid + "/inventory", own);
        assertThat(code(inv)).isZero();
        Map<String, Object> counts = (Map<String, Object>) data(inv).get("counts");
        assertThat(counts).hasSize(8);
        assertThat(((Number) counts.get("IDLE")).longValue()).isEqualTo(2);
        assertThat(((Number) counts.get("DELIVERING")).longValue()).isEqualTo(1);
        assertThat(((Number) counts.get("PENDING_IN")).longValue()).isZero();
        assertThat(((Number) data(inv).get("available")).longValue()).isEqualTo(2);
        assertThat(data(inv).get("belowWarning")).isEqualTo(true);

        assertThat(code(api.get("/api/v1/stations/" + sid + "/inventory", foreign))).isEqualTo(2002);
    }

    @Test
    void warningsListEnabledStationsBelowThreshold() {
        long low = P3aFixtures.insertStation(jdbc, 5);
        Map<String, Object> resp = api.get("/api/v1/stations/warnings", platform);
        assertThat(code(resp)).isZero();
        List<Long> ids = ((List<Map<String, Object>>) resp.get("data")).stream()
                .map(s -> ((Number) s.get("id")).longValue()).toList();
        assertThat(ids).contains(low);
    }
}
