package com.sems.unit;

import com.sems.common.MaskUtils;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;

class MaskUtilsTest {

    record Login(String phone, String password, String nickname) {
    }

    record Inner(String recipientPhone, String captchaCode) {
    }

    record Outer(String orderNo, Inner inner) {
    }

    @Test
    void masksPhoneKeepingPrefixAndSuffix() {
        assertThat(MaskUtils.maskPhone("13812341234")).isEqualTo("138****1234");
    }

    @Test
    void fullyMasksNonStandardPhone() {
        assertThat(MaskUtils.maskPhone("123")).isEqualTo("****");
        assertThat(MaskUtils.maskPhone(null)).isNull();
    }

    @Test
    void masksPasswordAndPhoneAtTopLevel() {
        String json = MaskUtils.maskParams(new Object[]{new Login("13812341234", "Sems@2026", "小王")});

        assertThat(json).contains("\"phone\":\"138****1234\"");
        assertThat(json).contains("\"password\":\"******\"");
        assertThat(json).doesNotContain("Sems@2026");
        assertThat(json).contains("\"nickname\":\"小王\"");
    }

    @Test
    void masksNestedFields() {
        String json = MaskUtils.maskParams(new Object[]{
                new Outer("OD1", new Inner("13900001234", "AB12"))});

        assertThat(json).contains("\"recipientPhone\":\"139****1234\"");
        assertThat(json).contains("\"captchaCode\":\"******\"");
        assertThat(json).doesNotContain("AB12");
    }

    @Test
    void skipsServletObjectsAndKeepsPlainArgs() {
        String json = MaskUtils.maskParams(new Object[]{new MockHttpServletRequest(), "plain"});

        assertThat(json).isEqualTo("[\"plain\"]");
    }

    record Booking(String phone, LocalDateTime borrowedAt, LocalDate day) {
    }

    /** 访问器抛异常，序列化必然失败。 */
    static class Broken {
        public String getBoom() {
            throw new IllegalStateException("boom");
        }
    }

    @Test
    void serializesLocalDateTimeAndLocalDateFields() {
        String json = MaskUtils.maskParams(new Object[]{
                new Booking("13812341234", LocalDateTime.of(2026, 11, 1, 10, 30, 5), LocalDate.of(2026, 11, 1))});

        assertThat(json).contains("\"phone\":\"138****1234\"");
        assertThat(json).contains("\"borrowedAt\":\"2026-11-01T10:30:05\"");
        assertThat(json).contains("\"day\":\"2026-11-01\"");
        assertThat(json).doesNotContain("<unserializable>");
    }

    @Test
    void unserializableArgBecomesPlaceholderWithoutThrowing() {
        String json = MaskUtils.maskParams(new Object[]{new Broken(), "plain"});

        assertThat(json).isEqualTo("[\"<unserializable>\",\"plain\"]");
    }

    @Test
    void truncatesOverlongParams() {
        String longValue = "x".repeat(3000);
        String json = MaskUtils.maskParams(new Object[]{longValue});

        assertThat(json).hasSize(2000);
        assertThat(json).endsWith("…(truncated)");
    }
}
