package com.sems.integration.p3c;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 消毒登记 T09、T10 贯通（A40、A41）。 */
class DisinfectIT extends P3cIT {

    private static Map<String, Object> item(String bagCode, String result, String defect) {
        if (defect == null) {
            return Map.of("bagCode", bagCode, "result", result);
        }
        return Map.of("bagCode", bagCode, "result", result, "defectDesc", defect);
    }

    @Test
    void passMovesBagToIdleWritesRecordAndAdjustsStock() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String code = f.bag(station, BagStatus.RECYCLING, 1, 50);
        redis.opsForValue().set("sems:stock:" + station, "5");

        Map<String, Object> body = f.post("/api/v1/disinfections",
                Map.of("method", "UV", "items", List.of(item(code, "PASS", null))), token);

        assertThat(P3cFixture.code(body)).isZero();
        assertThat((String) P3cFixture.data(body).get("batchNo")).startsWith("DS");
        assertThat(P3cFixture.data(body).get("success")).isEqualTo(1);
        assertThat(f.status(code)).isEqualTo("IDLE");
        assertThat(f.count("SELECT COUNT(*) FROM disinfect_record WHERE bag_code = ? AND result = 'PASS'", code))
                .isEqualTo(1);
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo("6");
    }

    @Test
    void useCountReachedMaxFailsAndBagStaysRecycling() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String code = f.bag(station, BagStatus.RECYCLING, 50, 50);

        Map<String, Object> body = f.post("/api/v1/disinfections",
                Map.of("method", "HEAT", "items", List.of(item(code, "PASS", null))), token);

        assertThat(P3cFixture.data(body).get("failed")).isEqualTo(1);
        assertThat(P3cFixture.items(body).get(0).get("code")).isEqualTo(4006);
        assertThat(f.status(code)).isEqualTo("RECYCLING");
        assertThat(f.count("SELECT COUNT(*) FROM disinfect_record WHERE bag_code = ?", code)).isZero();
    }

    @Test
    void failWithoutDefectIsPerBagFailureNotWholeRequest() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String bad = f.bag(station, BagStatus.RECYCLING, 1, 50);
        String good = f.bag(station, BagStatus.RECYCLING, 1, 50);

        Map<String, Object> body = f.post("/api/v1/disinfections", Map.of("method", "SPRAY",
                "items", List.of(item(bad, "FAIL", null), item(good, "PASS", null))), token);

        assertThat(P3cFixture.code(body)).isZero();
        assertThat(P3cFixture.data(body).get("success")).isEqualTo(1);
        assertThat(P3cFixture.data(body).get("failed")).isEqualTo(1);
        assertThat(P3cFixture.items(body).get(0).get("code")).isEqualTo(3001);
        assertThat(f.status(bad)).isEqualTo("RECYCLING");
        assertThat(f.status(good)).isEqualTo("IDLE");
    }

    @Test
    void failMovesBagToRepairingWithOpenRepairRecord() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String code = f.bag(station, BagStatus.RECYCLING, 1, 50);

        Map<String, Object> body = f.post("/api/v1/disinfections", Map.of("method", "UV",
                "items", List.of(item(code, "FAIL", "封口破损"))), token);

        assertThat(P3cFixture.data(body).get("success")).isEqualTo(1);
        assertThat(f.status(code)).isEqualTo("REPAIRING");
        assertThat(f.count("SELECT COUNT(*) FROM maintenance_record WHERE bag_code = ? AND status = 'OPEN' "
                + "AND type = 'REPAIR' AND description = '封口破损'", code)).isEqualTo(1);
        assertThat(f.count("SELECT COUNT(*) FROM disinfect_record WHERE bag_code = ? AND result = 'FAIL' "
                + "AND defect_desc = '封口破损'", code)).isEqualTo(1);
    }

    @Test
    void otherStationAdminIsDeniedWithCode2002() {
        long home = f.station("ENABLED");
        long other = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, other));
        String code = f.bag(home, BagStatus.RECYCLING, 1, 50);

        Map<String, Object> body = f.post("/api/v1/disinfections",
                Map.of("method", "UV", "items", List.of(item(code, "PASS", null))), token);

        assertThat(P3cFixture.items(body).get(0).get("code")).isEqualTo(2002);
        assertThat(f.status(code)).isEqualTo("RECYCLING");
    }

    @Test
    void unknownMethodIsParamInvalid() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String code = f.bag(station, BagStatus.RECYCLING, 1, 50);

        Map<String, Object> body = f.post("/api/v1/disinfections",
                Map.of("method", "XX", "items", List.of(item(code, "PASS", null))), token);

        assertThat(P3cFixture.code(body)).isEqualTo(3001);
    }

    @Test
    void listFiltersByResultAndForcesOwnStation() {
        long mine = f.station("ENABLED");
        long other = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, mine));
        String code = f.bag(mine, BagStatus.RECYCLING, 1, 50);
        f.post("/api/v1/disinfections", Map.of("method", "UV",
                "items", List.of(item(code, "PASS", null))), token);

        Map<String, Object> body = f.get("/api/v1/disinfections?result=PASS&stationId=" + other, token);

        assertThat(P3cFixture.code(body)).isZero();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> records = (List<Map<String, Object>>) P3cFixture.data(body).get("records");
        assertThat(records).isNotEmpty();
        assertThat(records).allSatisfy(r -> assertThat(r.get("stationId")).isEqualTo((int) mine));
    }
}
