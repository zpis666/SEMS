package com.sems.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 统计端到端（A52~A55）。其他 IT 与本类共用一个库，全局数字只断言前后差值，站点级断言限定在本用例新建的站点。
 * 时间统一用 Asia/Shanghai，避免 JVM 默认时区影响"今日"判定。
 */
class StatsIT extends AbstractIT {

    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private static final String ADMIN_PHONE = "13900000101";
    /** 与 V2 种子平台管理员相同的哈希（初始密码 Sems@2026），本用例直接插入已完成改密的账号。 */
    private static final String SEED_HASH = "$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2";
    private static final List<String> SERIES_STATUSES =
            List.of("PENDING_IN", "IDLE", "DELIVERING", "RECYCLING", "TRANSFERRING", "REPAIRING");

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;
    private String adminToken;
    private long adminId;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, "
                + "must_change_password) VALUES (?, ?, '统计管理员', 'PLATFORM_ADMIN', NULL, 'ENABLED', 0, 0) "
                + "ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'PLATFORM_ADMIN', "
                + "station_id = NULL, status = 'ENABLED', token_version = 0, must_change_password = 0",
                ADMIN_PHONE, SEED_HASH);
        adminToken = token(api.login(ADMIN_PHONE, ApiSupport.SEED_PASSWORD));
        adminId = jdbc.queryForObject("SELECT id FROM sys_user WHERE phone = ?", Long.class, ADMIN_PHONE);
    }

    @Test
    void kpiTrendDistributionAndTurnoverMatchTestData() {
        Map<String, Object> beforeOverview = data(api.get("/api/v1/stats/overview", adminToken));
        Map<String, Object> beforeTrend = data(api.get("/api/v1/stats/order-trend?days=3", adminToken));

        // 站点编码与名称带随机后缀，避免与其他 IT 或重跑冲突
        String tag = String.valueOf(nextSeq());
        String nameA = "统计甲站" + tag;
        String nameB = "统计乙站" + tag;
        long stationA = insertStation("ST-S" + tag + "A", nameA);
        long stationB = insertStation("ST-S" + tag + "B", nameB);
        long bagA1 = insertBag(stationA, "IDLE");
        long bagA2 = insertBag(stationA, "IDLE");
        long bagA3 = insertBag(stationA, "DELIVERING");
        insertBag(stationA, "SCRAPPED");
        long bagB1 = insertBag(stationB, "IDLE");
        insertBag(stationB, "PENDING_IN");

        LocalDateTime now = LocalDateTime.now(SHANGHAI);
        LocalDateTime twoDaysAgo = now.minusDays(2);
        LocalDateTime anHourAgo = now.minusHours(1);
        // o1、o2：A 站两笔已完成；o3：A 站在持且逾期；o4：B 站今日取件并完成
        insertOrder("PICKUP", "FINISHED", bagA1, stationA, twoDaysAgo, anHourAgo, false);
        insertOrder("SEND", "FINISHED", bagA2, stationA, twoDaysAgo, anHourAgo, false);
        insertOrder("PICKUP", "IN_USE", bagA3, stationA, twoDaysAgo, null, true);
        insertOrder("PICKUP", "FINISHED", bagB1, stationB, now, now, false);

        // KPI：全局计数只看差值
        Map<String, Object> afterOverview = data(api.get("/api/v1/stats/overview", adminToken));
        assertThat(delta(beforeOverview, afterOverview, "totalBags")).isEqualTo(6);
        assertThat(delta(beforeOverview, afterOverview, "holdingOrderCount")).isEqualTo(1);
        assertThat(delta(beforeOverview, afterOverview, "overdueOrderCount")).isEqualTo(1);
        assertThat(delta(beforeOverview, afterOverview, "todayBorrowCount")).isEqualTo(1);
        Map<String, Object> beforeDist = castMap(beforeOverview.get("statusDistribution"));
        Map<String, Object> afterDist = castMap(afterOverview.get("statusDistribution"));
        assertThat(afterDist).containsKeys("PENDING_IN", "IDLE", "DELIVERING", "RECYCLING",
                "TRANSFERRING", "REPAIRING", "SCRAPPED", "LOST");
        assertThat(num(afterDist.get("IDLE")) - num(beforeDist.get("IDLE"))).isEqualTo(3);
        assertThat(num(afterDist.get("DELIVERING")) - num(beforeDist.get("DELIVERING"))).isEqualTo(1);
        assertThat(num(afterDist.get("SCRAPPED")) - num(beforeDist.get("SCRAPPED"))).isEqualTo(1);
        assertThat(num(afterDist.get("PENDING_IN")) - num(beforeDist.get("PENDING_IN"))).isEqualTo(1);
        assertThat(decimal(afterOverview.get("turnover30d"))).isGreaterThanOrEqualTo(BigDecimal.ZERO);

        // 趋势（近 3 天）：按日补 0，逐日比较差值
        Map<String, Object> afterTrend = data(api.get("/api/v1/stats/order-trend?days=3", adminToken));
        List<String> dates = castList(afterTrend.get("dates"));
        assertThat(dates).hasSize(3);
        assertThat(dates.get(2)).isEqualTo(LocalDate.now(SHANGHAI).toString());
        long[] pickup = diffs(beforeTrend, afterTrend, "pickup");
        long[] send = diffs(beforeTrend, afterTrend, "send");
        long[] finished = diffs(beforeTrend, afterTrend, "finished");
        assertThat(pickup[index(dates, twoDaysAgo)]).isEqualTo(2);
        assertThat(pickup[index(dates, now)]).isEqualTo(1);
        assertThat(send[index(dates, twoDaysAgo)]).isEqualTo(1);
        // 完成数按整段差值求和：anHourAgo 与 now 可能落在同一天，不能逐日相加
        assertThat(sum(finished)).isEqualTo(3);

        // 站点周转率（只看本用例站点）：A = 2 完成 / 3 循环袋 = 0.67；B = 1 / 1 = 1.00
        List<Map<String, Object>> turnover = castMapList(api.get("/api/v1/stats/turnover", adminToken).get("data"));
        Map<String, Object> rowA = findStation(turnover, stationA);
        Map<String, Object> rowB = findStation(turnover, stationB);
        assertThat(num(rowA.get("finishedCount"))).isEqualTo(2);
        assertThat(num(rowA.get("circulatingCount"))).isEqualTo(3);
        // JSON 数字经客户端解析为 Double，按数值比较，不比较字符串形式
        assertThat(decimal(rowA.get("turnover"))).isEqualByComparingTo("0.67");
        assertThat(num(rowB.get("finishedCount"))).isEqualTo(1);
        assertThat(num(rowB.get("circulatingCount"))).isEqualTo(1);
        assertThat(decimal(rowB.get("turnover"))).isEqualByComparingTo("1.00");

        // 库存分布：终态不计，非终态 6 态堆叠，站点按 id 排序
        Map<String, Object> dist = data(api.get("/api/v1/stats/stock-distribution", adminToken));
        List<String> stations = castList(dist.get("stations"));
        int idxA = stations.indexOf(nameA);
        int idxB = stations.indexOf(nameB);
        assertThat(idxA).isGreaterThanOrEqualTo(0);
        assertThat(idxB).isGreaterThan(idxA);
        List<Map<String, Object>> series = castMapList(dist.get("series"));
        assertThat(series).extracting(s -> s.get("status")).containsExactlyElementsOf(SERIES_STATUSES);
        assertThat(seriesData(series, "IDLE").get(idxA)).isEqualTo(2L);
        assertThat(seriesData(series, "DELIVERING").get(idxA)).isEqualTo(1L);
        assertThat(seriesData(series, "IDLE").get(idxB)).isEqualTo(1L);
        assertThat(seriesData(series, "PENDING_IN").get(idxB)).isEqualTo(1L);
        assertThat(seriesData(series, "PENDING_IN").get(idxA)).isEqualTo(0L);
    }

    @Test
    void daysOutOfRangeReturns3001AndUserIsForbidden() {
        assertThat(code(api.get("/api/v1/stats/order-trend?days=91", adminToken))).isEqualTo(3001);
        assertThat(code(api.get("/api/v1/stats/turnover?days=0", adminToken))).isEqualTo(3001);
        assertThat(code(api.get("/api/v1/stats/turnover?days=90", adminToken))).isZero();

        String phone = "13900000102";
        api.register(phone, ApiSupport.PASSWORD, "统计访客");
        String userToken = token(api.login(phone, ApiSupport.PASSWORD));
        assertThat(code(api.get("/api/v1/stats/overview", userToken))).isEqualTo(2001);
    }

    private long insertStation(String stationCode, String name) {
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, '统计测试地址', 5, 'ENABLED')", stationCode, name);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, stationCode);
    }

    private long insertBag(long stationId, String status) {
        String bagCode = String.format("SJB-M-2611-%05d-0", nextSeq());
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                + "VALUES (?, 'M', ?, ?, 0, 50, 0, 'BBSTATS0001')", bagCode, stationId, status);
        return jdbc.queryForObject("SELECT id FROM bag WHERE bag_code = ?", Long.class, bagCode);
    }

    private void insertOrder(String orderType, String status, long bagId, long stationId,
                             LocalDateTime borrowedAt, LocalDateTime finishedAt, boolean overdue) {
        String bagCode = jdbc.queryForObject("SELECT bag_code FROM bag WHERE id = ?", String.class, bagId);
        jdbc.update("INSERT INTO bag_order (order_no, client_request_id, order_type, user_id, bag_id, bag_code, "
                        + "borrow_station_id, status, overdue_flag, borrowed_at, finished_at) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                "ODSTAT" + nextSeq(), UUID.randomUUID().toString(), orderType, adminId, bagId, bagCode,
                stationId, status, overdue ? 1 : 0, borrowedAt, finishedAt);
    }

    private static int nextSeq() {
        return ThreadLocalRandom.current().nextInt(10000, 99999);
    }

    private static long num(Object value) {
        return ((Number) value).longValue();
    }

    private static BigDecimal decimal(Object value) {
        return new BigDecimal(value.toString());
    }

    private static long sum(long[] values) {
        long total = 0;
        for (long v : values) {
            total += v;
        }
        return total;
    }

    private static long delta(Map<String, Object> before, Map<String, Object> after, String key) {
        return num(after.get(key)) - num(before.get(key));
    }

    private static long[] diffs(Map<String, Object> before, Map<String, Object> after, String key) {
        List<Object> b = castList(before.get(key));
        List<Object> a = castList(after.get(key));
        long[] out = new long[a.size()];
        for (int i = 0; i < a.size(); i++) {
            out[i] = num(a.get(i)) - (i < b.size() ? num(b.get(i)) : 0);
        }
        return out;
    }

    private static int index(List<String> dates, LocalDateTime when) {
        int i = dates.indexOf(when.toLocalDate().toString());
        assertThat(i).as("日期 %s 在趋势区间内", when.toLocalDate()).isGreaterThanOrEqualTo(0);
        return i;
    }

    private static Map<String, Object> findStation(List<Map<String, Object>> rows, long stationId) {
        return rows.stream()
                .filter(r -> num(r.get("stationId")) == stationId)
                .findFirst()
                .orElseThrow(() -> new AssertionError("未找到站点 " + stationId));
    }

    private static List<Long> seriesData(List<Map<String, Object>> series, String status) {
        Map<String, Object> s = series.stream()
                .filter(x -> status.equals(x.get("status")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("缺少状态序列 " + status));
        return castList(s.get("data")).stream().map(v -> num(v)).toList();
    }

    @SuppressWarnings("unchecked")
    private static <T> List<T> castList(Object value) {
        return (List<T>) value;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> castMapList(Object value) {
        return (List<Map<String, Object>>) value;
    }
}
