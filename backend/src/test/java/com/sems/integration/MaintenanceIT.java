package com.sems.integration;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static org.assertj.core.api.Assertions.assertThat;

class MaintenanceIT extends AbstractIT {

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
    void repairThenCompleteReturnsBagToRecyclingAndClosesRecord() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String admin = stationAdmin(sid);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);

        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair",
                Map.of("description", "外壳破损"), admin))).isZero();
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.REPAIRING);
        assertThat(P3aFixtures.countIdle(jdbc, sid)).isZero();

        List<Map<String, Object>> open = records(bag, admin);
        assertThat(open).hasSize(1);
        assertThat(open.get(0)).containsEntry("type", "REPAIR").containsEntry("status", "OPEN");

        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair-complete",
                Map.of("remark", "已更换外壳"), admin))).isZero();
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.RECYCLING);

        Map<String, Object> closed = records(bag, admin).get(0);
        assertThat(closed).containsEntry("status", "CLOSED").containsEntry("result", "REPAIRED");
        assertThat(closed.get("handlerId")).isNotNull();

        Map<String, Object> trace = api.get("/api/v1/bags/" + bag + "/trace", admin);
        assertThat((List<Map<String, Object>>) trace.get("data")).anySatisfy(row -> {
            assertThat(row.get("event")).isEqualTo("REPAIR");
            assertThat(row.get("refType")).isEqualTo("MAINTENANCE");
        });
    }

    @Test
    void repairCompleteWithoutOpenRecordReturns4001() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.REPAIRING);
        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair-complete", Map.of(), stationAdmin(sid))))
                .isEqualTo(4001);
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.REPAIRING);
    }

    @Test
    void blankRepairDescriptionIsRejected() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair", Map.of("description", ""),
                stationAdmin(sid)))).isEqualTo(3001);
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.IDLE);
    }

    @Test
    void scrapFromIdleDecrementsStockAndWritesScrapRecord() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String admin = stationAdmin(sid);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);

        assertThat(code(api.post("/api/v1/bags/" + bag + "/scrap", Map.of("reason", "严重变形"), admin))).isZero();
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.SCRAPPED);
        assertThat(P3aFixtures.countIdle(jdbc, sid)).isZero();

        Map<String, Object> rec = records(bag, admin).get(0);
        assertThat(rec).containsEntry("type", "SCRAP").containsEntry("result", "SCRAPPED")
                .containsEntry("status", "CLOSED");
    }

    @Test
    void scrapFromRecyclingNeedsNoStockChange() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.RECYCLING);
        assertThat(code(api.post("/api/v1/bags/" + bag + "/scrap", Map.of("reason", "消毒不合格"),
                stationAdmin(sid)))).isZero();
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.SCRAPPED);
    }

    @Test
    void scrapFromRepairingClosesOpenRepairRecord() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String admin = stationAdmin(sid);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair", Map.of("description", "破损"), admin)))
                .isZero();

        assertThat(code(api.post("/api/v1/bags/" + bag + "/scrap", Map.of("reason", "无法修复"), admin))).isZero();
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.SCRAPPED);

        List<Map<String, Object>> all = records(bag, admin);
        assertThat(all).hasSize(2);
        assertThat(all).allSatisfy(r -> assertThat(r.get("status")).isEqualTo("CLOSED"));
        assertThat(all).extracting(r -> r.get("result")).containsOnly("SCRAPPED");
    }

    @Test
    void otherStationAdminCannotRepairAndRecordsAreScoped() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        long other = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        String foreign = stationAdmin(other);

        assertThat(code(api.post("/api/v1/bags/" + bag + "/repair", Map.of("description", "破损"), foreign)))
                .isEqualTo(2002);
        assertThat(P3aFixtures.statusOf(jdbc, bag)).isEqualTo(BagStatus.IDLE);

        // 站管查询记录时站点被强制为本站，看不到他站袋的记录
        assertThat(records(bag, foreign)).isEmpty();
    }

    private String stationAdmin(long stationId) {
        return token(api.login(P3aFixtures.insertUser(jdbc, Role.STATION_ADMIN, stationId), ApiSupport.PASSWORD));
    }

    private List<Map<String, Object>> records(String bagCode, String token) {
        Map<String, Object> resp = api.get("/api/v1/maintenance-records?bagCode=" + bagCode + "&pageSize=20", token);
        assertThat(code(resp)).isZero();
        return (List<Map<String, Object>>) data(resp).get("records");
    }
}
