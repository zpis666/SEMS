package com.sems.module.maintenance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.mapper.MaintenanceRecordMapper;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDateTime;

/**
 * 维修报废记录的写入与关闭。供 T11/T12/T13 规则的 action 调用，
 * 也供消毒不合格（T10）复用 openRepair。只依赖 Mapper，避免规则与服务之间的循环依赖。
 */
@Component
public class MaintenanceRecordWriter {

    static final String TYPE_REPAIR = "REPAIR";
    static final String TYPE_SCRAP = "SCRAP";
    static final String STATUS_OPEN = "OPEN";
    static final String STATUS_CLOSED = "CLOSED";
    public static final String RESULT_REPAIRED = "REPAIRED";
    public static final String RESULT_SCRAPPED = "SCRAPPED";

    private final MaintenanceRecordMapper mapper;
    private final Clock clock;

    public MaintenanceRecordWriter(MaintenanceRecordMapper mapper, Clock clock) {
        this.mapper = mapper;
        this.clock = clock;
    }

    /** 写入 OPEN 维修记录，返回记录 id。 */
    public Long openRepair(Long bagId, String bagCode, Long stationId, String description, Long reporterId) {
        MaintenanceRecord record = new MaintenanceRecord();
        record.setBagId(bagId);
        record.setBagCode(bagCode);
        record.setStationId(stationId);
        record.setType(TYPE_REPAIR);
        record.setDescription(description);
        record.setStatus(STATUS_OPEN);
        record.setReporterId(reporterId);
        mapper.insert(record);
        return record.getId();
    }

    /** 袋的 OPEN 维修记录，无则 null。 */
    public MaintenanceRecord findOpenRepair(Long bagId) {
        return mapper.selectOne(new LambdaQueryWrapper<MaintenanceRecord>()
                .eq(MaintenanceRecord::getBagId, bagId)
                .eq(MaintenanceRecord::getType, TYPE_REPAIR)
                .eq(MaintenanceRecord::getStatus, STATUS_OPEN));
    }

    /** 关闭 OPEN 维修记录；带前态条件，0 行视为并发冲突。 */
    public void closeRepair(Long recordId, String result, Long handlerId) {
        int rows = mapper.update(null, new LambdaUpdateWrapper<MaintenanceRecord>()
                .eq(MaintenanceRecord::getId, recordId)
                .eq(MaintenanceRecord::getStatus, STATUS_OPEN)
                .set(MaintenanceRecord::getStatus, STATUS_CLOSED)
                .set(MaintenanceRecord::getResult, result)
                .set(MaintenanceRecord::getHandlerId, handlerId)
                .set(MaintenanceRecord::getClosedAt, LocalDateTime.now(clock)));
        if (rows != 1) {
            throw new BizException(ErrorCode.CONCURRENT_CONFLICT);
        }
    }

    /** 写入报废记录（直接关闭，result=SCRAPPED），返回记录 id。 */
    public Long recordScrap(Long bagId, String bagCode, Long stationId, String reason, Long operatorId) {
        LocalDateTime now = LocalDateTime.now(clock);
        MaintenanceRecord record = new MaintenanceRecord();
        record.setBagId(bagId);
        record.setBagCode(bagCode);
        record.setStationId(stationId);
        record.setType(TYPE_SCRAP);
        record.setDescription(reason);
        record.setStatus(STATUS_CLOSED);
        record.setResult(RESULT_SCRAPPED);
        record.setReporterId(operatorId);
        record.setHandlerId(operatorId);
        record.setClosedAt(now);
        mapper.insert(record);
        return record.getId();
    }
}
