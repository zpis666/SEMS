package com.sems.integration.filter;

import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * SDS 6.1 筛选字段覆盖：每个列表接口的筛选参数至少有一个断言证明其被绑定并生效。
 * 数据使用本用例新建的站点、账号与袋，因此断言的 total 是精确值，不受其他 IT 数据影响。
 * 站管以外的平台视角调用，避免站点范围被强制覆盖。
 */
class FilterCoverageIT extends P4bIT {

    private String platform;

    /** 精确窗口边界：本用例数据产生于 now 附近，since 早于数据、until 早于数据，later 晚于数据。 */
    private String since() {
        return LocalDateTime.now().minusHours(1).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private String until() {
        return LocalDateTime.now().minusHours(1).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private String later() {
        return LocalDateTime.now().plusHours(1).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private long total(String path) {
        Map<String, Object> body = f.get(path, platform);
        assertThat(code(body)).as("GET %s", path).isZero();
        return ((Number) data(body).get("total")).longValue();
    }

    @Test
    void usersFilterByPhoneRoleAndStatus() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        long user = f.user(Role.STATION_ADMIN, station);
        String phone = f.phoneOf(user);

        assertThat(total("/api/v1/users?phone=" + phone)).isEqualTo(1);
        assertThat(total("/api/v1/users?phone=" + phone + "&role=USER")).isZero();
        assertThat(total("/api/v1/users?phone=" + phone + "&role=STATION_ADMIN")).isEqualTo(1);
        assertThat(total("/api/v1/users?phone=" + phone + "&status=ENABLED")).isEqualTo(1);

        jdbc.update("UPDATE sys_user SET status = 'DISABLED' WHERE id = ?", user);
        assertThat(total("/api/v1/users?phone=" + phone + "&status=DISABLED")).isEqualTo(1);
        assertThat(total("/api/v1/users?phone=" + phone + "&status=ENABLED")).isZero();
    }

    @Test
    void bagsFilterByStationStatusSpecBagCodeAndOrder() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        String idleS = f.bag(station, BagStatus.IDLE, "S", 0, 50);
        String idleM = f.bag(station, BagStatus.IDLE, "M", 0, 50);
        f.bag(station, BagStatus.DELIVERING, "S", 0, 50);

        assertThat(total("/api/v1/bags?stationId=" + station)).isEqualTo(3);
        assertThat(total("/api/v1/bags?stationId=" + station + "&status=IDLE")).isEqualTo(2);
        assertThat(total("/api/v1/bags?stationId=" + station + "&status=DELIVERING")).isEqualTo(1);
        assertThat(total("/api/v1/bags?stationId=" + station + "&spec=M")).isEqualTo(1);
        assertThat(total("/api/v1/bags?stationId=" + station + "&status=IDLE&spec=S")).isEqualTo(1);
        assertThat(total("/api/v1/bags?bagCode=" + idleM)).isEqualTo(1);

        Map<String, Object> ordered = f.get("/api/v1/bags?stationId=" + station + "&status=IDLE"
                + "&orderBy=bagCode,desc", platform);
        assertThat(code(ordered)).isZero();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> records = (List<Map<String, Object>>) data(ordered).get("records");
        assertThat(records).extracting(r -> r.get("bagCode")).containsExactly(
                java.util.Collections.max(List.of(idleS, idleM)), java.util.Collections.min(List.of(idleS, idleM)));
    }

    @Test
    void maintenanceRecordsFilterByTypeStatusBagCodeAndTime() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        String admin = f.token(f.user(Role.STATION_ADMIN, station));
        String repaired = f.bag(station, BagStatus.IDLE);
        String scrapped = f.bag(station, BagStatus.IDLE);
        assertThat(code(f.post("/api/v1/bags/" + repaired + "/repair", Map.of("description", "破损"), admin)))
                .isZero();
        assertThat(code(f.post("/api/v1/bags/" + scrapped + "/scrap", Map.of("reason", "报废"), admin))).isZero();

        String base = "/api/v1/maintenance-records?bagCode=" + repaired;
        assertThat(total(base)).isEqualTo(1);
        assertThat(total(base + "&type=REPAIR")).isEqualTo(1);
        assertThat(total(base + "&type=SCRAP")).isZero();
        assertThat(total(base + "&status=OPEN")).isEqualTo(1);
        assertThat(total(base + "&status=CLOSED")).isZero();
        assertThat(total(base + "&beginTime=" + since())).isEqualTo(1);
        assertThat(total(base + "&endTime=" + until())).isZero();
        assertThat(total(base + "&beginTime=" + since() + "&endTime=" + later())).isEqualTo(1);
        assertThat(total(base + "&beginTime=" + later())).isZero();
        assertThat(total("/api/v1/maintenance-records?bagCode=" + scrapped + "&type=SCRAP")).isEqualTo(1);
    }

    @Test
    void disinfectionsFilterByStationMethodResultBagCodeAndTime() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        String admin = f.token(f.user(Role.STATION_ADMIN, station));
        String bag = f.bag(station, BagStatus.RECYCLING);

        assertThat(code(f.post("/api/v1/disinfections", Map.of("method", "SPRAY", "items",
                List.of(Map.of("bagCode", bag, "result", "PASS"))), admin))).isZero();

        String base = "/api/v1/disinfections?stationId=" + station;
        assertThat(total(base)).isEqualTo(1);
        assertThat(total(base + "&method=SPRAY")).isEqualTo(1);
        assertThat(total(base + "&method=UV")).isZero();
        assertThat(total(base + "&result=PASS")).isEqualTo(1);
        assertThat(total(base + "&result=FAIL")).isZero();
        assertThat(total(base + "&bagCode=" + bag)).isEqualTo(1);
        assertThat(total(base + "&beginTime=" + since())).isEqualTo(1);
        assertThat(total(base + "&endTime=" + until())).isZero();
        assertThat(total(base + "&beginTime=" + since() + "&endTime=" + later())).isEqualTo(1);
        assertThat(total(base + "&beginTime=" + later())).isZero();
    }

    @Test
    void inventoryChecksFilterByStation() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        long other = f.station("ENABLED");
        String admin = f.token(f.user(Role.STATION_ADMIN, station));
        String bag = f.bag(station, BagStatus.IDLE);

        assertThat(code(f.post("/api/v1/inventory-checks", Map.of("bagCodes", List.of(bag), "remark", "月检"),
                admin))).isZero();

        assertThat(total("/api/v1/inventory-checks?stationId=" + station)).isEqualTo(1);
        assertThat(total("/api/v1/inventory-checks?stationId=" + other)).isZero();
    }

    @Test
    void allocationsFilterByStatusAndStation() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        assertThat(code(f.post("/api/v1/allocations", Map.of("fromStationId", from, "toStationId", to,
                "plannedCount", 1), platform))).isZero();

        assertThat(total("/api/v1/allocations?stationId=" + from)).isEqualTo(1);
        assertThat(total("/api/v1/allocations?stationId=" + to)).isEqualTo(1);
        assertThat(total("/api/v1/allocations?stationId=" + from + "&status=CREATED")).isEqualTo(1);
        assertThat(total("/api/v1/allocations?stationId=" + from + "&status=COMPLETED")).isZero();
        assertThat(total("/api/v1/allocations?status=CREATED&stationId=" + to)).isEqualTo(1);
    }

    @Test
    void stockRecordsFilterByStationEventDirectionAndTime() {
        platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        String admin = f.token(f.user(Role.STATION_ADMIN, station));
        String bag = f.bag(station, BagStatus.PENDING_IN);
        assertThat(code(f.post("/api/v1/bags/stock-in", Map.of("bagCodes", List.of(bag)), admin))).isZero();

        String base = "/api/v1/stock-records?stationId=" + station;
        assertThat(total(base)).isEqualTo(1);
        assertThat(total(base + "&event=STOCK_IN")).isEqualTo(1);
        assertThat(total(base + "&event=BORROW")).isZero();
        assertThat(total(base + "&direction=IN")).isEqualTo(1);
        assertThat(total(base + "&direction=OUT")).isZero();
        assertThat(total(base + "&beginTime=" + since())).isEqualTo(1);
        assertThat(total(base + "&endTime=" + until())).isZero();
        assertThat(total(base + "&beginTime=" + since() + "&endTime=" + later())).isEqualTo(1);
        assertThat(total(base + "&beginTime=" + later())).isZero();
    }

    @Test
    void auditLogsFilterByUserModuleActionAndTime() throws Exception {
        long userId = f.user(Role.PLATFORM_ADMIN, null);
        platform = f.token(userId);
        long station = f.station("ENABLED");
        assertThat(code(f.post("/api/v1/bags/batch", Map.of("stationId", station, "spec", "S", "count", 1),
                platform))).isZero();

        String base = "/api/v1/audit-logs?userId=" + userId + "&module=BAG&action=BATCH_CREATE";
        assertThat(ChainFixture.await(() -> total(base) >= 1, 5_000)).isTrue();
        assertThat(total(base)).isEqualTo(1);
        assertThat(total("/api/v1/audit-logs?userId=" + userId + "&module=BAG&action=STOCK_IN")).isZero();
        assertThat(total(base + "&beginTime=" + since())).isEqualTo(1);
        assertThat(total(base + "&endTime=" + until())).isZero();
        assertThat(total(base + "&beginTime=" + since() + "&endTime=" + later())).isEqualTo(1);
        assertThat(total(base + "&beginTime=" + later())).isZero();
    }
}
