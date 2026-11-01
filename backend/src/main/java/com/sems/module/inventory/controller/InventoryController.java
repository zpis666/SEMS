package com.sems.module.inventory.controller;

import com.sems.audit.AuditLog;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.inventory.dto.InventoryCheckReq;
import com.sems.module.inventory.dto.InventoryCheckVO;
import com.sems.module.inventory.dto.InventoryQuery;
import com.sems.module.inventory.service.InventoryService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "盘点")
@RestController
@RequestMapping("/api/v1/inventory-checks")
public class InventoryController {

    private final InventoryService inventoryService;

    public InventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "INVENTORY", action = "SUBMIT")
    @Operation(summary = "提交盘点，返回差异结果")
    @PostMapping
    public Result<InventoryCheckVO> submit(@Valid @RequestBody InventoryCheckReq req) {
        return Result.ok(inventoryService.submit(req));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "盘点记录查询（含差异详情）")
    @GetMapping
    public Result<PageResult<InventoryCheckVO>> list(@Valid @ModelAttribute InventoryQuery query) {
        return Result.ok(inventoryService.list(query));
    }
}
