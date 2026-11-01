package com.sems.module.maintenance.controller;

import com.sems.audit.AuditLog;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.common.ValidBagCode;
import com.sems.module.maintenance.dto.MaintenanceQuery;
import com.sems.module.maintenance.dto.RepairDoneReq;
import com.sems.module.maintenance.dto.RepairReq;
import com.sems.module.maintenance.dto.ScrapReq;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.service.MaintenanceService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "维修报废")
@Validated
@RestController
@RequestMapping("/api/v1")
public class MaintenanceController {

    private final MaintenanceService maintenanceService;

    public MaintenanceController(MaintenanceService maintenanceService) {
        this.maintenanceService = maintenanceService;
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "BAG", action = "REPAIR", target = "#bagCode")
    @Operation(summary = "报修（T11）")
    @PostMapping("/bags/{bagCode}/repair")
    public Result<Void> repair(@ValidBagCode @PathVariable("bagCode") String bagCode,
                               @Valid @RequestBody RepairReq req) {
        maintenanceService.repair(bagCode, req.description());
        return Result.ok(null);
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "BAG", action = "REPAIR_COMPLETE", target = "#bagCode")
    @Operation(summary = "修复完成（T12），修好后须重新消毒")
    @PostMapping("/bags/{bagCode}/repair-complete")
    public Result<Void> repairComplete(@ValidBagCode @PathVariable("bagCode") String bagCode,
                                       @Valid @RequestBody RepairDoneReq req) {
        maintenanceService.repairComplete(bagCode, req.remark());
        return Result.ok(null);
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "BAG", action = "SCRAP", target = "#bagCode")
    @Operation(summary = "报废（T13）")
    @PostMapping("/bags/{bagCode}/scrap")
    public Result<Void> scrap(@ValidBagCode @PathVariable("bagCode") String bagCode,
                              @Valid @RequestBody ScrapReq req) {
        maintenanceService.scrap(bagCode, req.reason());
        return Result.ok(null);
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "维修报废记录查询（站管限本站）")
    @GetMapping("/maintenance-records")
    public Result<PageResult<MaintenanceRecord>> records(@Valid @ModelAttribute MaintenanceQuery query) {
        return Result.ok(maintenanceService.records(query));
    }
}
