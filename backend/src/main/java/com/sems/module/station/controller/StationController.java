package com.sems.module.station.controller;

import com.sems.audit.AuditLog;
import com.sems.common.Result;
import com.sems.module.station.dto.StationInventoryVO;
import com.sems.module.station.dto.StationSaveReq;
import com.sems.module.station.dto.StationStatusReq;
import com.sems.module.station.dto.StationVO;
import com.sems.module.station.dto.StationWarningVO;
import com.sems.module.station.service.StationService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@Tag(name = "站点")
@Validated
@RestController
@RequestMapping("/api/v1/stations")
public class StationController {

    private final StationService stationService;

    public StationController(StationService stationService) {
        this.stationService = stationService;
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @Operation(summary = "站点列表（含可用库存，用户只见启用站点）")
    @GetMapping
    public Result<List<StationVO>> list() {
        return Result.ok(stationService.list());
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "低库存预警列表")
    @GetMapping("/warnings")
    public Result<List<StationWarningVO>> warnings() {
        return Result.ok(stationService.warnings());
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "STATION", action = "CREATE")
    @Operation(summary = "新建站点")
    @PostMapping
    public Result<StationVO> create(@Valid @RequestBody StationSaveReq req) {
        return Result.ok(stationService.create(req));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "STATION", action = "UPDATE", target = "#id")
    @Operation(summary = "修改站点")
    @PutMapping("/{id}")
    public Result<StationVO> update(@PathVariable("id") Long id, @Valid @RequestBody StationSaveReq req) {
        return Result.ok(stationService.update(id, req));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "STATION", action = "CHANGE_STATUS", target = "#id")
    @Operation(summary = "启停站点（停用前置：无非终态袋）")
    @PutMapping("/{id}/status")
    public Result<Void> changeStatus(@PathVariable("id") Long id, @Valid @RequestBody StationStatusReq req) {
        stationService.changeStatus(id, req.status());
        return Result.ok(null);
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "站点库存（各状态数量、可用库存、是否低于预警）")
    @GetMapping("/{id}/inventory")
    public Result<StationInventoryVO> inventory(@PathVariable("id") Long id) {
        return Result.ok(stationService.inventory(id));
    }
}
