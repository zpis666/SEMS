package com.sems.unit.security;

import com.sems.security.PasswordService;
import com.sems.security.ValidPasswordValidator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class PasswordRuleTest {

    private final ValidPasswordValidator validator = new ValidPasswordValidator();

    @ParameterizedTest
    @ValueSource(strings = {"abcd1234", "Passw0rd", "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6", "Sems@2026"})
    void acceptsEightToThirtyTwoWithLetterAndDigit(String password) {
        assertThat(validator.isValid(password, null)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "abc1234",                           // 7 位
            "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q", // 33 位
            "abcdefgh",                          // 无数字
            "12345678",                          // 无字母
            "abcd 1234"                          // 含空白
    })
    void rejectsViolations(String password) {
        assertThat(validator.isValid(password, null)).isFalse();
    }

    @Test
    void nullIsLeftToNotBlankRule() {
        assertThat(validator.isValid(null, null)).isTrue();
    }

    @Test
    void randomInitialPasswordAlwaysMeetsRule() {
        var service = new PasswordService();
        for (int i = 0; i < 200; i++) {
            String password = service.randomInitialPassword();
            assertThat(password).hasSize(12);
            assertThat(validator.isValid(password, null)).isTrue();
        }
    }

    @Test
    void hashMatchesOnlyOriginal() {
        var service = new PasswordService();
        String hash = service.hash("Passw0rd");

        assertThat(hash).startsWith("$2");
        assertThat(service.matches("Passw0rd", hash)).isTrue();
        assertThat(service.matches("Passw0rX", hash)).isFalse();
    }
}
