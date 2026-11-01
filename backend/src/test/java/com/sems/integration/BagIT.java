package com.sems.integration;

import com.sems.common.BagCodeUtils;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static org.assertj.core.api.Assertions.assertThat;

class BagIT extends AbstractIT {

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
        platform = token(api.login(P3aFixtures.insertUser(jdbc, Role.PLATFORM_ADMIN, null), ApiSupport.PASSWORD));
    }

    @Test
    void batchCreateProducesValidConsecutiveCodes() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        Map<String, Object> resp = batch(sid, "M", 3, platform);
        assertThat(code(resp)).isZero();

        String batchNo = (String) data(resp).get("batchNo");
        List<String> codes = bagCodes(resp);
        assertThat(batchNo).startsWith("BB").hasSize(14);
        assertThat(codes).hasSize(3).allSatisfy(c -> assertThat(BagCodeUtils.isValid(c)).isTrue());
        List<Integer> serials = serials(codes);
        assertThat(serials.get(1)).isEqualTo(serials.get(0) + 1);
        assertThat(serials.get(2)).isEqualTo(serials.get(1) + 1);

        Map<String, Object> list = api.get("/api/v1/bags?batchNo=" + batchNo + "&pageSize=10", platform);
        assertThat(code(list)).isZero();
        assertThat(((Number) data(list).get("total")).longValue()).isEqualTo(3);
        List<Map<String, Object>> records = (List<Map<String, Object>>) data(list).get("records");
        assertThat(records).allSatisfy(r -> assertThat(r.get("status")).isEqualTo("PENDING_IN"));
    }

    @Test
    void batchCreateOnDisabledStationFailsAndWritesNothing() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        jdbc.update("UPDATE station SET status = 'DISABLED' WHERE id = ?", sid);

        assertThat(code(batch(sid, "S", 2, platform))).isEqualTo(4009);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bag WHERE station_id = ?", Long.class, sid)).isZero();
    }

    @Test
    void stockInMovesOwnBagsToIdleAndRejectsForeignStation() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        long other = P3aFixtures.insertStation(jdbc, 0);
        List<String> codes = bagCodes(batch(sid, "L", 2, platform));
        String own = token(api.login(P3aFixtures.insertUser(jdbc, Role.STATION_ADMIN, sid), ApiSupport.PASSWORD));
        String foreign = token(api.login(P3aFixtures.insertUser(jdbc, Role.STATION_ADMIN, other),
                ApiSupport.PASSWORD));

        Map<String, Object> resp = api.post("/api/v1/bags/stock-in", Map.of("bagCodes", codes), own);
        assertThat(code(resp)).isZero();
        assertThat(((Number) data(resp).get("success")).intValue()).isEqualTo(2);
        assertThat(codes).allSatisfy(c -> assertThat(P3aFixtures.statusOf(jdbc, c)).isEqualTo(BagStatus.IDLE));
        assertThat(P3aFixtures.countIdle(jdbc, sid)).isEqualTo(2);

        Map<String, Object> trace = api.get("/api/v1/bags/" + codes.get(0) + "/trace", own);
        assertThat(code(trace)).isZero();
        List<Map<String, Object>> rows = (List<Map<String, Object>>) trace.get("data");
        assertThat(rows).anySatisfy(row -> {
            assertThat(row.get("event")).isEqualTo("STOCK_IN");
            assertThat(row.get("fromStatus")).isEqualTo("PENDING_IN");
            assertThat(row.get("toStatus")).isEqualTo("IDLE");
        });

        // 他站站管入库：单只失败记 2002，不影响其余（这里仅一只袋，整体成功计数为 0）
        List<String> more = bagCodes(batch(sid, "L", 1, platform));
        Map<String, Object> denied = api.post("/api/v1/bags/stock-in", Map.of("bagCodes", more), foreign);
        assertThat(code(denied)).isZero();
        assertThat(((Number) data(denied).get("failed")).intValue()).isEqualTo(1);
        assertThat(((Number) ((List<Map<String, Object>>) data(denied).get("items")).get(0).get("code")).intValue())
                .isEqualTo(2002);
        assertThat(P3aFixtures.statusOf(jdbc, more.get(0))).isEqualTo(BagStatus.PENDING_IN);
    }

    @Test
    void stockInWithInvalidCodeFailsWholeRequest() {
        String own = token(api.login(P3aFixtures.insertUser(jdbc, Role.STATION_ADMIN,
                P3aFixtures.insertStation(jdbc, 0)), ApiSupport.PASSWORD));
        Map<String, Object> resp = api.post("/api/v1/bags/stock-in",
                Map.of("bagCodes", List.of("SJB-M-2611-00001-A")), own);
        assertThat(code(resp)).isEqualTo(3001);
    }

    @Test
    void userScanReturnsMinimalFieldsAndBorrowability() {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);
        String user = token(api.login(P3aFixtures.insertUser(jdbc, Role.USER, null), ApiSupport.PASSWORD));

        Map<String, Object> resp = api.get("/api/v1/bags/" + bag, user);
        assertThat(code(resp)).isZero();
        Map<String, Object> d = data(resp);
        assertThat(d).containsKeys("bagCode", "spec", "status", "stationId", "stationName", "borrowable");
        assertThat(d).doesNotContainKeys("id", "useCount", "maxUseCount", "batchNo", "createdAt");
        assertThat(d.get("borrowable")).isEqualTo(true);

        Map<String, Object> full = api.get("/api/v1/bags/" + bag, platform);
        assertThat(data(full)).containsKeys("useCount", "maxUseCount", "batchNo");
    }

    @Test
    void invalidBagCodeIsRejectedBeforeLookup() {
        String user = token(api.login(P3aFixtures.insertUser(jdbc, Role.USER, null), ApiSupport.PASSWORD));
        assertThat(code(api.get("/api/v1/bags/NOT-A-CODE", user))).isEqualTo(3001);
    }

    @Test
    void singleQrcodeIsA300x340Png() throws IOException {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        String bag = P3aFixtures.insertBag(jdbc, sid, BagStatus.IDLE);

        ResponseEntity<byte[]> resp = rest.exchange("/api/v1/bags/" + bag + "/qrcode", HttpMethod.GET,
                authed(platform, MediaType.IMAGE_PNG), byte[].class);
        assertThat(resp.getStatusCode().value()).isEqualTo(200);
        assertThat(resp.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(resp.getBody()));
        assertThat(image.getWidth()).isEqualTo(300);
        assertThat(image.getHeight()).isEqualTo(340);
    }

    @Test
    void batchZipContainsOnePngPerBag() throws IOException {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        Map<String, Object> resp = batch(sid, "S", 3, platform);
        String batchNo = (String) data(resp).get("batchNo");

        ResponseEntity<byte[]> zip = rest.exchange("/api/v1/bags/qrcodes?batchNo=" + batchNo, HttpMethod.GET,
                authed(platform, MediaType.parseMediaType("application/zip")), byte[].class);
        assertThat(zip.getStatusCode().value()).isEqualTo(200);
        assertThat(zip.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION)).contains(batchNo + ".zip");

        List<String> names = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip.getBody()))) {
            for (ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                names.add(e.getName());
            }
        }
        assertThat(names).hasSize(3).allSatisfy(n -> assertThat(n).endsWith(".png"));
    }

    @Test
    void concurrentBatchesOfSameSpecNeverProduceDuplicateCodes() throws Exception {
        long sid = P3aFixtures.insertStation(jdbc, 0);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Map<String, Object>>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                futures.add(pool.submit(() -> batch(sid, "L", 25, platform)));
            }
            List<String> all = new ArrayList<>();
            for (Future<Map<String, Object>> f : futures) {
                Map<String, Object> resp = f.get();
                assertThat(code(resp)).isZero();
                all.addAll(bagCodes(resp));
            }
            assertThat(all).hasSize(50);
            assertThat(Set.copyOf(all)).hasSize(50);
            assertThat(all).allSatisfy(c -> assertThat(BagCodeUtils.isValid(c)).isTrue());
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bag WHERE bag_code IN (" + quoted(all) + ")",
                    Long.class)).isEqualTo(50);
        } finally {
            pool.shutdownNow();
        }
    }

    private Map<String, Object> batch(long stationId, String spec, int count, String token) {
        return api.post("/api/v1/bags/batch", Map.of("stationId", stationId, "spec", spec, "count", count), token);
    }

    private static List<String> bagCodes(Map<String, Object> resp) {
        return (List<String>) data(resp).get("bagCodes");
    }

    private static List<Integer> serials(List<String> codes) {
        return codes.stream().map(c -> Integer.parseInt(c.substring(11, 16))).toList();
    }

    private static String quoted(List<String> codes) {
        return String.join(",", codes.stream().map(c -> "'" + c + "'").toList());
    }

    private static HttpEntity<Void> authed(String token, MediaType accept) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setAccept(List.of(accept));
        return new HttpEntity<>(headers);
    }
}
