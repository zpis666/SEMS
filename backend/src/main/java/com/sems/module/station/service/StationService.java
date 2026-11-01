package com.sems.module.station.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.station.dto.StationInventoryVO;
import com.sems.module.station.dto.StationSaveReq;
import com.sems.module.station.dto.StationVO;
import com.sems.module.station.dto.StationWarningVO;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.module.station.mapper.StationQueryMapper;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 站点档案与库存视图（SDS 5.3.2）。
 * isEnabled / requireEnabled 供其他模块（状态机守卫）只读调用。
 */
@Service
public class StationService {

    public static final String ENABLED = "ENABLED";
    public static final String DISABLED = "DISABLED";

    private final StationMapper stationMapper;
    private final StationQueryMapper queryMapper;
    private final DataScopeChecker dataScope;

    public StationService(StationMapper stationMapper, StationQueryMapper queryMapper, DataScopeChecker dataScope) {
        this.stationMapper = stationMapper;
        this.queryMapper = queryMapper;
        this.dataScope = dataScope;
    }

    /** 站点存在且启用。 */
    public boolean isEnabled(Long stationId) {
        Station station = stationMapper.selectById(stationId);
        return station != null && ENABLED.equals(station.getStatus());
    }

    /** 不存在 3002，停用 4009。 */
    public void requireEnabled(Long stationId) {
        Station station = stationMapper.selectById(stationId);
        if (station == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "站点不存在");
        }
        if (!ENABLED.equals(station.getStatus())) {
            throw new BizException(ErrorCode.STATION_DISABLED);
        }
    }

    /** 站点实体，不存在 3002。供其他模块取站点名等只读信息。 */
    public Station find(Long stationId) {
        Station station = stationMapper.selectById(stationId);
        if (station == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "站点不存在");
        }
        return station;
    }

    public List<StationVO> list() {
        boolean enabledOnly = CurrentUser.require().role() == Role.USER;
        return queryMapper.selectWithAvailable(enabledOnly ? 1 : 0);
    }

    public StationVO create(StationSaveReq req) {
        requireUnique(req.stationCode(), req.name(), null);
        Station station = new Station();
        station.setStationCode(req.stationCode());
        station.setName(req.name());
        station.setAddress(req.address());
        station.setOpenHours(req.openHours());
        station.setWarnThreshold(req.warnThreshold());
        station.setStatus(ENABLED);
        stationMapper.insert(station);
        return view(station.getId());
    }

    public StationVO update(Long id, StationSaveReq req) {
        find(id);
        requireUnique(req.stationCode(), req.name(), id);
        // 显式 set 全部可改字段，使 openHours 等可置空
        stationMapper.update(null, new LambdaUpdateWrapper<Station>()
                .eq(Station::getId, id)
                .set(Station::getStationCode, req.stationCode())
                .set(Station::getName, req.name())
                .set(Station::getAddress, req.address())
                .set(Station::getOpenHours, req.openHours())
                .set(Station::getWarnThreshold, req.warnThreshold()));
        return view(id);
    }

    /** 停用前置：非终态袋数须为 0（4011）。启用无前置。 */
    public void changeStatus(Long id, String status) {
        find(id);
        if (DISABLED.equals(status) && queryMapper.countOpenBags(id) > 0) {
            throw new BizException(ErrorCode.STATION_HAS_OPEN_BAGS);
        }
        stationMapper.update(null, new LambdaUpdateWrapper<Station>()
                .eq(Station::getId, id)
                .set(Station::getStatus, status));
    }

    public StationInventoryVO inventory(Long id) {
        // 先做归属判断（站管查他站 2002），再确认站点存在
        dataScope.requireOwnStation(id);
        Station station = find(id);

        Map<String, Long> counts = new LinkedHashMap<>();
        for (BagStatus status : BagStatus.values()) {
            counts.put(status.name(), 0L);
        }
        for (Map<String, Object> row : queryMapper.countByStatus(id)) {
            counts.put((String) row.get("status"), ((Number) row.get("cnt")).longValue());
        }

        long available = counts.get(BagStatus.IDLE.name());
        StationInventoryVO vo = new StationInventoryVO();
        vo.setStationId(id);
        vo.setCounts(counts);
        vo.setAvailable(available);
        vo.setWarnThreshold(station.getWarnThreshold());
        vo.setBelowWarning(available < station.getWarnThreshold());
        return vo;
    }

    public List<StationWarningVO> warnings() {
        return queryMapper.selectWarnings();
    }

    private StationVO view(Long id) {
        Station station = find(id);
        StationVO vo = new StationVO();
        vo.setId(station.getId());
        vo.setStationCode(station.getStationCode());
        vo.setName(station.getName());
        vo.setAddress(station.getAddress());
        vo.setOpenHours(station.getOpenHours());
        vo.setWarnThreshold(station.getWarnThreshold());
        vo.setStatus(station.getStatus());
        vo.setAvailable(queryMapper.countIdle(id));
        return vo;
    }

    /** 站点编码与名称均唯一（3003）；修改时排除自身。 */
    private void requireUnique(String stationCode, String name, Long excludeId) {
        long dup = stationMapper.selectCount(new LambdaQueryWrapper<Station>()
                .and(w -> w.eq(Station::getStationCode, stationCode).or().eq(Station::getName, name))
                .ne(excludeId != null, Station::getId, excludeId));
        if (dup > 0) {
            throw new BizException(ErrorCode.ALREADY_EXISTS, "站点编码或名称已存在");
        }
    }
}
