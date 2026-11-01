package com.sems.integration.p3c;

import com.sems.common.BagCodeUtils;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 库存盘点（A42、A43）：差异计算，且不改变袋状态。 */
class InventoryIT extends P3cIT {

    @Test
    void submitReportsMissingAndExtraWithoutChangingBags() {
        long station = f.station("ENABLED");
        long other = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        String b1 = f.bag(station, BagStatus.IDLE, 0, 50);
        String b2 = f.bag(station, BagStatus.IDLE, 0, 50);
        String b3 = f.bag(station, BagStatus.IDLE, 0, 50);
        String foreign = f.bag(other, BagStatus.IDLE, 0, 50);
        String unknown = BagCodeUtils.build("L", "2699", 1);

        Map<String, Object> body = f.post("/api/v1/inventory-checks", Map.of(
                "bagCodes", List.of(b1, b2, foreign, unknown), "remark", "月末盘点"), token);

        assertThat(P3cFixture.code(body)).isZero();
        Map<String, Object> data = P3cFixture.data(body);
        assertThat(data.get("checkNo")).isInstanceOf(String.class);
        assertThat((String) data.get("checkNo")).startsWith("IC");
        assertThat(data.get("bookCount")).isEqualTo(3);
        assertThat(data.get("actualCount")).isEqualTo(4);
        assertThat(data.get("diffCount")).isEqualTo(3);
        @SuppressWarnings("unchecked")
        Map<String, Object> diff = (Map<String, Object>) data.get("diff");
        assertThat(diff.get("missing")).isEqualTo(List.of(Map.of("bagCode", b3)));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> extra = (List<Map<String, Object>>) diff.get("extra");
        assertThat(extra).hasSize(2);
        assertThat(extra.get(0)).containsEntry("bagCode", foreign).containsEntry("status", "IDLE")
                .containsEntry("stationId", (int) other);
        assertThat(extra.get(1)).containsEntry("bagCode", unknown).containsEntry("status", "NOT_FOUND");

        assertThat(f.status(b3)).isEqualTo("IDLE");
        assertThat(f.status(foreign)).isEqualTo("IDLE");
        assertThat(f.count("SELECT COUNT(*) FROM bag_transfer_log WHERE bag_code IN (?, ?)", b1, b3)).isZero();
    }

    @Test
    void invalidCodeRejectsWholeRequestWithCode3001() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));

        Map<String, Object> body = f.post("/api/v1/inventory-checks",
                Map.of("bagCodes", List.of("NOT-A-CODE")), token);

        assertThat(P3cFixture.code(body)).isEqualTo(3001);
    }

    @Test
    void listShowsOwnStationRecordsWithDiffDetail() {
        long station = f.station("ENABLED");
        String token = f.token(f.user(Role.STATION_ADMIN, station));
        f.bag(station, BagStatus.IDLE, 0, 50);
        String bag = f.bag(station, BagStatus.IDLE, 0, 50);
        f.post("/api/v1/inventory-checks", Map.of("bagCodes", List.of(bag)), token);

        Map<String, Object> body = f.get("/api/v1/inventory-checks", f.token(f.user(Role.PLATFORM_ADMIN, null)));

        assertThat(P3cFixture.code(body)).isZero();
        assertThat(P3cFixture.data(body).get("total")).isNotNull();
    }
}
