package com.sems.module.stats.mapper;

import lombok.Data;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.LocalDateTime;
import java.util.List;

/** 统计聚合（SDS 7.7），SQL 见 mapper/stats/StatsMapper.xml，实时计算、不建汇总表。 */
@Mapper
public interface StatsMapper {

    /** 袋按状态计数（全部 8 态，缺失由 Service 补 0）。 */
    List<StatusCountRow> countBagsByStatus();

    /** 取袋数：borrowed_at 落在 [begin, end)。 */
    long countBorrowedBetween(@Param("begin") LocalDateTime begin, @Param("end") LocalDateTime end);

    /** 进行中订单：在持状态（基线 4.2）。 */
    long countHoldingOrders();

    /** 逾期订单：overdue_flag=1 且在持（SDS 7.7.1）。 */
    long countOverdueHoldingOrders();

    /** 平台完成订单数：status=FINISHED 且 finished_at ∈ [begin, end)。 */
    long countFinishedOrders(@Param("begin") LocalDateTime begin, @Param("end") LocalDateTime end);

    /** 平台循环袋数：status ∉ {PENDING_IN, SCRAPPED, LOST}（基线第 6 章）。 */
    long countCirculatingBags();

    /** 按日取袋数（取件/寄件分别计）。 */
    List<DayTypeCountRow> countBorrowedByDay(@Param("begin") LocalDateTime begin, @Param("end") LocalDateTime end);

    /** 按日完成数。 */
    List<DayCountRow> countFinishedByDay(@Param("begin") LocalDateTime begin, @Param("end") LocalDateTime end);

    /** 站点×状态库存，含无袋站点（status 为 null）；终态不计。 */
    List<StationStatusRow> countStockByStationStatus();

    /** 各站期间完成数，按 borrow_station_id 归属。 */
    List<StationCountRow> countFinishedByStation(@Param("begin") LocalDateTime begin, @Param("end") LocalDateTime end);

    /** 各站循环袋数，按 bag.station_id 归属。 */
    List<StationCountRow> countCirculatingByStation();

    List<StationRow> listStations();

    @Data
    class StatusCountRow {
        private String status;
        private long cnt;
    }

    @Data
    class DayCountRow {
        private String bizDay;
        private long cnt;
    }

    @Data
    class DayTypeCountRow {
        private String bizDay;
        private String orderType;
        private long cnt;
    }

    @Data
    class StationStatusRow {
        private Long stationId;
        private String stationName;
        private String status;
        private long cnt;
    }

    @Data
    class StationCountRow {
        private Long stationId;
        private long cnt;
    }

    @Data
    class StationRow {
        private Long id;
        private String name;
    }
}
