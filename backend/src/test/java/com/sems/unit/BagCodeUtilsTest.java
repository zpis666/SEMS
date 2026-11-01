package com.sems.unit;

import com.sems.common.BagCodeUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 基线 10.1 测试向量（已用脚本验证）。 */
class BagCodeUtilsTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "SJB-L-2609-00001-5",
            "SJB-M-2609-00002-G",
            "SJB-S-2611-00123-N",
            "SJB-L-2612-99999-E"
    })
    void acceptsBaselineVectors(String code) {
        assertThat(BagCodeUtils.isValid(code)).isTrue();
    }

    @Test
    void rejectsTamperedCheckChar() {
        assertThat(BagCodeUtils.isValid("SJB-L-2609-00001-6")).isFalse();
        assertThat(BagCodeUtils.isValid("SJB-M-2609-00002-H")).isFalse();
    }

    @Test
    void rejectsTamperedBody() {
        // 流水号被改动，校验位不再匹配
        assertThat(BagCodeUtils.isValid("SJB-L-2609-00002-5")).isFalse();
    }

    @Test
    void rejectsUnknownSpec() {
        assertThat(BagCodeUtils.isValid("SJB-X-2609-00001-5")).isFalse();
    }

    @Test
    void rejectsWrongLength() {
        assertThat(BagCodeUtils.isValid("SJB-L-2609-0001-5")).isFalse();
        assertThat(BagCodeUtils.isValid("SJB-L-2609-000001-5")).isFalse();
    }

    @Test
    void rejectsLowercaseAndCheckCharOutsideAlphabet() {
        assertThat(BagCodeUtils.isValid("sjb-l-2609-00001-5")).isFalse();
        // S 不在 31 字符校验字母表中
        assertThat(BagCodeUtils.isValid("SJB-L-2609-00001-S")).isFalse();
    }

    @Test
    void rejectsNullAndTrailingNewline() {
        assertThat(BagCodeUtils.isValid(null)).isFalse();
        assertThat(BagCodeUtils.isValid("SJB-L-2609-00001-5\n")).isFalse();
    }

    @Test
    void buildReproducesBaselineVectors() {
        assertThat(BagCodeUtils.build("L", "2609", 1)).isEqualTo("SJB-L-2609-00001-5");
        assertThat(BagCodeUtils.build("M", "2609", 2)).isEqualTo("SJB-M-2609-00002-G");
        assertThat(BagCodeUtils.build("S", "2611", 123)).isEqualTo("SJB-S-2611-00123-N");
        assertThat(BagCodeUtils.build("L", "2612", 99999)).isEqualTo("SJB-L-2612-99999-E");
    }

    @Test
    void buildRejectsInvalidInput() {
        assertThatThrownBy(() -> BagCodeUtils.build("X", "2609", 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BagCodeUtils.build("L", "26", 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BagCodeUtils.build("L", "2609", 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BagCodeUtils.build("L", "2609", 100_000)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void checkCharIsDerivedFromBody() {
        assertThat(BagCodeUtils.checkChar("L260900001")).isEqualTo('5');
        assertThat(BagCodeUtils.checkChar("M260900002")).isEqualTo('G');
    }
}
