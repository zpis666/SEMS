package com.sems.unit.stats;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.stats.dto.StationTurnoverVO;
import com.sems.module.stats.dto.TrendVO;
import com.sems.module.stats.mapper.StatsMapper;
import com.sems.module.stats.service.StatsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StatsServiceTest {

    /** 2026-11-01 10:00 Asia/Shanghai */
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai"));

    private StatsMapper mapper;
    private StatsService service;

    @BeforeEach
    void setUp() {
        mapper = mock(StatsMapper.class);
        service = new StatsService(mapper, CLOCK);
    }

    @Test
    void turnoverFormulaUsesTwoDecimalsHalfUp() {
        assertThat(StatsService.rate(3, 4)).isEqualByComparingTo("0.75");
        assertThat(StatsService.rate(2, 3)).isEqualByComparingTo("0.67");
        assertThat(StatsService.rate(1, 3)).isEqualByComparingTo("0.33");
        assertThat(StatsService.rate(5, 4)).isEqualByComparingTo("1.25");
        assertThat(StatsService.rate(3, 4).scale()).isEqualTo(2);
    }

    @Test
    void turnoverIsZeroWhenDenominatorIsZero() {
        BigDecimal rate = StatsService.rate(7, 0);
        assertThat(rate).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(rate.scale()).isEqualTo(2);
    }

    @Test
    void stationTurnoverUsesWindowAndZeroDenominator() {
        StatsMapper.StationRow a = new StatsMapper.StationRow();
        a.setId(1L);
        a.setName("A站");
        StatsMapper.StationRow b = new StatsMapper.StationRow();
        b.setId(2L);
        b.setName("B站");
        when(mapper.listStations()).thenReturn(List.of(a, b));
        StatsMapper.StationCountRow fin = new StatsMapper.StationCountRow();
        fin.setStationId(1L);
        fin.setCnt(3);
        when(mapper.countFinishedByStation(any(), any())).thenReturn(List.of(fin));
        StatsMapper.StationCountRow circ = new StatsMapper.StationCountRow();
        circ.setStationId(1L);
        circ.setCnt(4);
        when(mapper.countCirculatingByStation()).thenReturn(List.of(circ));

        List<StationTurnoverVO> rows = service.turnover(null);

        // 默认 30 天：[t1 − 30 天, t1)
        verify(mapper).countFinishedByStation(LocalDateTime.of(2026, 10, 2, 10, 0),
                LocalDateTime.of(2026, 11, 1, 10, 0));
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).turnover()).isEqualByComparingTo("0.75");
        assertThat(rows.get(0).finishedCount()).isEqualTo(3);
        assertThat(rows.get(0).circulatingCount()).isEqualTo(4);
        assertThat(rows.get(1).turnover()).isEqualByComparingTo(BigDecimal.ZERO);
    }

    @Test
    void daysBoundariesFollowC25() {
        assertThatThrownBy(() -> service.orderTrend(0)).isInstanceOf(BizException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PARAM_INVALID);
        assertThatThrownBy(() -> service.orderTrend(91)).isInstanceOf(BizException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PARAM_INVALID);
        assertThatThrownBy(() -> service.turnover(0)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> service.turnover(91)).isInstanceOf(BizException.class);

        assertThat(service.orderTrend(1).dates()).containsExactly("2026-11-01");
        assertThat(service.orderTrend(90).dates()).hasSize(90);
        assertThat(service.orderTrend(null).dates()).hasSize(30);
    }

    @Test
    void trendZeroFillsEveryDayAndSplitsPickupFromSend() {
        StatsMapper.DayTypeCountRow pickup = new StatsMapper.DayTypeCountRow();
        pickup.setBizDay("2026-11-01");
        pickup.setOrderType("PICKUP");
        pickup.setCnt(2);
        StatsMapper.DayTypeCountRow send = new StatsMapper.DayTypeCountRow();
        send.setBizDay("2026-10-30");
        send.setOrderType("SEND");
        send.setCnt(1);
        when(mapper.countBorrowedByDay(any(), any())).thenReturn(List.of(pickup, send));
        StatsMapper.DayCountRow fin = new StatsMapper.DayCountRow();
        fin.setBizDay("2026-10-31");
        fin.setCnt(5);
        when(mapper.countFinishedByDay(any(), any())).thenReturn(List.of(fin));

        TrendVO trend = service.orderTrend(3);

        assertThat(trend.dates()).containsExactly("2026-10-30", "2026-10-31", "2026-11-01");
        assertThat(trend.pickup()).containsExactly(0L, 0L, 2L);
        assertThat(trend.send()).containsExactly(1L, 0L, 0L);
        assertThat(trend.finished()).containsExactly(0L, 5L, 0L);
        verify(mapper).countBorrowedByDay(eq(LocalDateTime.of(2026, 10, 30, 0, 0)),
                eq(LocalDateTime.of(2026, 11, 2, 0, 0)));
    }
}
