package com.sems.unit;

import com.sems.common.ErrorCode;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** 与基线第 7 章逐条对照。 */
class ErrorCodeTest {

    private static final Map<Integer, HttpStatus> BASELINE = Map.ofEntries(
            Map.entry(0, HttpStatus.OK),
            Map.entry(1001, HttpStatus.UNAUTHORIZED),
            Map.entry(1002, HttpStatus.UNAUTHORIZED),
            Map.entry(1003, HttpStatus.UNAUTHORIZED),
            Map.entry(1004, HttpStatus.BAD_REQUEST),
            Map.entry(1005, HttpStatus.UNAUTHORIZED),
            Map.entry(1006, HttpStatus.FORBIDDEN),
            Map.entry(2001, HttpStatus.FORBIDDEN),
            Map.entry(2002, HttpStatus.FORBIDDEN),
            Map.entry(3001, HttpStatus.BAD_REQUEST),
            Map.entry(3002, HttpStatus.NOT_FOUND),
            Map.entry(3003, HttpStatus.CONFLICT),
            Map.entry(4001, HttpStatus.CONFLICT),
            Map.entry(4002, HttpStatus.CONFLICT),
            Map.entry(4003, HttpStatus.CONFLICT),
            Map.entry(4004, HttpStatus.CONFLICT),
            Map.entry(4005, HttpStatus.CONFLICT),
            Map.entry(4006, HttpStatus.CONFLICT),
            Map.entry(4007, HttpStatus.CONFLICT),
            Map.entry(4008, HttpStatus.CONFLICT),
            Map.entry(4009, HttpStatus.CONFLICT),
            Map.entry(4010, HttpStatus.CONFLICT),
            Map.entry(4011, HttpStatus.CONFLICT),
            Map.entry(5001, HttpStatus.TOO_MANY_REQUESTS),
            Map.entry(5000, HttpStatus.INTERNAL_SERVER_ERROR)
    );

    @Test
    void hasExactlyTwentyFiveCodes() {
        assertThat(ErrorCode.values()).hasSize(25);
        assertThat(BASELINE).hasSize(25);
    }

    @Test
    void codesAreUnique() {
        Set<Integer> codes = Arrays.stream(ErrorCode.values())
                .map(ErrorCode::getCode)
                .collect(Collectors.toSet());
        assertThat(codes).hasSize(25);
    }

    @Test
    void httpMappingMatchesBaseline() {
        for (ErrorCode ec : ErrorCode.values()) {
            assertThat(BASELINE).containsKey(ec.getCode());
            assertThat(ec.getHttpStatus()).as("HTTP of %s", ec).isEqualTo(BASELINE.get(ec.getCode()));
        }
    }

    @Test
    void securityEventsAreExactlyFour() {
        Set<Integer> security = Arrays.stream(ErrorCode.values())
                .filter(ErrorCode::isSecurityEvent)
                .map(ErrorCode::getCode)
                .collect(Collectors.toSet());
        assertThat(security).containsExactlyInAnyOrder(1001, 2001, 2002, 4001);
    }
}
