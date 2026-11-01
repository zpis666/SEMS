package com.sems.module.stats.service;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.stats.dto.OverviewVO;
import com.sems.module.stats.dto.StationTurnoverVO;
import com.sems.module.stats.dto.StockDistributionVO;
import com.sems.module.stats.dto.TrendVO;
import com.sems.module.stats.mapper.StatsMapper;
import com.sems.statemachine.BagStatus;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 统计口径实现（SDS 7.7，基线第 6 章）。所有数值实时聚合。 */
@Service
public class StatsService {

    // C-25：days 取值 1~90，趋势与周转率默认 30；KPI 周转率固定取近 30 天
    static final int DAYS_DEFAULT = 30;
    static final int DAYS_MIN = 1;
    static final int DAYS_MAX = 90;

    private static final String PICKUP = "PICKUP";
    private static final String SEND = "SEND";

    private final StatsMapper mapper;
    private final Clock clock;

    public StatsService(StatsMapper mapper, Clock clock) {
        this.mapper = mapper;
        this.clock = clock;
    }

    /** A52：KPI。 */
    public OverviewVO overview() {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime todayStart = now.toLocalDate().atStartOfDay();
        LocalDateTime tomorrowStart = todayStart.plusDays(1);

        Map<BagStatus, Long> distribution = new EnumMap<>(BagStatus.class);
        for (BagStatus status : BagStatus.values()) {
            distribution.put(status, 0L);
        }
        for (StatsMapper.StatusCountRow row : mapper.countBagsByStatus()) {
            distribution.put(BagStatus.valueOf(row.getStatus()), row.getCnt());
        }
        long totalBags = distribution.values().stream().mapToLong(Long::longValue).sum();

        Map<String, Long> statusDistribution = new LinkedHashMap<>();
        distribution.forEach((status, cnt) -> statusDistribution.put(status.name(), cnt));

        LocalDateTime windowStart = now.minusDays(DAYS_DEFAULT);
        long finished = mapper.countFinishedOrders(windowStart, now);
        long circulating = mapper.countCirculatingBags();

        return new OverviewVO(
                totalBags,
                statusDistribution,
                mapper.countBorrowedBetween(todayStart, tomorrowStart),
                mapper.countHoldingOrders(),
                mapper.countOverdueHoldingOrders(),
                rate(finished, circulating));
    }

    /** A53：订单趋势，区间 [今日 − (days−1), 明日)，按日补 0。 */
    public TrendVO orderTrend(Integer days) {
        int n = resolveDays(days);
        LocalDate today = LocalDate.now(clock);
        LocalDate first = today.minusDays(n - 1L);
        LocalDateTime begin = first.atStartOfDay();
        LocalDateTime end = today.plusDays(1).atStartOfDay();

        Map<String, Long> pickupByDay = new HashMap<>();
        Map<String, Long> sendByDay = new HashMap<>();
        for (StatsMapper.DayTypeCountRow row : mapper.countBorrowedByDay(begin, end)) {
            if (PICKUP.equals(row.getOrderType())) {
                pickupByDay.merge(row.getBizDay(), row.getCnt(), Long::sum);
            } else if (SEND.equals(row.getOrderType())) {
                sendByDay.merge(row.getBizDay(), row.getCnt(), Long::sum);
            }
        }
        Map<String, Long> finishedByDay = new HashMap<>();
        for (StatsMapper.DayCountRow row : mapper.countFinishedByDay(begin, end)) {
            finishedByDay.merge(row.getBizDay(), row.getCnt(), Long::sum);
        }

        List<String> dates = first.datesUntil(today.plusDays(1)).map(LocalDate::toString).toList();
        return new TrendVO(
                dates,
                dates.stream().map(d -> pickupByDay.getOrDefault(d, 0L)).toList(),
                dates.stream().map(d -> sendByDay.getOrDefault(d, 0L)).toList(),
                dates.stream().map(d -> finishedByDay.getOrDefault(d, 0L)).toList());
    }

    /** A54：各站库存分布，终态不计；stations 与 series.data 等长，缺失补 0。 */
    public StockDistributionVO stockDistribution() {
        Map<Long, String> stationNames = new LinkedHashMap<>();
        Map<Long, Map<String, Long>> countByStation = new LinkedHashMap<>();
        for (StatsMapper.StationStatusRow row : mapper.countStockByStationStatus()) {
            stationNames.putIfAbsent(row.getStationId(), row.getStationName());
            Map<String, Long> counts = countByStation.computeIfAbsent(row.getStationId(), id -> new HashMap<>());
            if (row.getStatus() != null) {
                counts.put(row.getStatus(), row.getCnt());
            }
        }

        List<BagStatus> statuses = java.util.Arrays.stream(BagStatus.values())
                .filter(s -> !s.isTerminal())
                .toList();
        List<String> stations = List.copyOf(stationNames.values());
        List<StockDistributionVO.Series> series = statuses.stream()
                .map(s -> new StockDistributionVO.Series(s.name(),
                        countByStation.keySet().stream()
                                .map(id -> countByStation.get(id).getOrDefault(s.name(), 0L))
                                .toList()))
                .toList();
        return new StockDistributionVO(stations, series);
    }

    /** A55：各站周转率，区间 [now − days, now)。 */
    public List<StationTurnoverVO> turnover(Integer days) {
        int n = resolveDays(days);
        LocalDateTime t1 = LocalDateTime.now(clock);
        LocalDateTime t0 = t1.minusDays(n);

        Map<Long, Long> finishedByStation = new HashMap<>();
        for (StatsMapper.StationCountRow row : mapper.countFinishedByStation(t0, t1)) {
            finishedByStation.put(row.getStationId(), row.getCnt());
        }
        Map<Long, Long> circulatingByStation = new HashMap<>();
        for (StatsMapper.StationCountRow row : mapper.countCirculatingByStation()) {
            circulatingByStation.put(row.getStationId(), row.getCnt());
        }

        return mapper.listStations().stream()
                .map(s -> {
                    long finished = finishedByStation.getOrDefault(s.getId(), 0L);
                    long circulating = circulatingByStation.getOrDefault(s.getId(), 0L);
                    return new StationTurnoverVO(s.getId(), s.getName(), finished, circulating,
                            rate(finished, circulating));
                })
                .toList();
    }

    /** days 为空取默认 30；越界（C-25）→ 3001。 */
    static int resolveDays(Integer days) {
        if (days == null) {
            return DAYS_DEFAULT;
        }
        if (days < DAYS_MIN || days > DAYS_MAX) {
            throw new BizException(ErrorCode.PARAM_INVALID, "days 须在 1~90 之间");
        }
        return days;
    }

    /** 基线第 6 章：完成数 ÷ 循环袋数，两位小数 HALF_UP；分母为 0 记 0。 */
    public static BigDecimal rate(long finished, long circulating) {
        if (circulating == 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return BigDecimal.valueOf(finished)
                .divide(BigDecimal.valueOf(circulating), 2, RoundingMode.HALF_UP);
    }
}
