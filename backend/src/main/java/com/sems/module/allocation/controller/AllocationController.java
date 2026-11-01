package com.sems.module.allocation.controller;

import com.sems.audit.AuditLog;
import com.sems.common.BatchResult;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.allocation.dto.AllocationDetailVO;
import com.sems.module.allocation.dto.AllocationQuery;
import com.sems.module.allocation.dto.AllocationVO;
import com.sems.module.allocation.dto.BagCodesReq;
import com.sems.module.allocation.dto.CreateAllocationReq;
import com.sems.module.allocation.dto.DispatchReq;
import com.sems.module.allocation.service.AllocationService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "调拨")
@RestController
@RequestMapping("/api/v1/allocations")
public class AllocationController {

    private final AllocationService allocationService;

    public AllocationController(AllocationService allocationService) {
        this.allocationService = allocationService;
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "ALLOCATION", action = "CREATE")
    @Operation(summary = "创建调拨单")
    @PostMapping
    public Result<AllocationVO> create(@Valid @RequestBody CreateAllocationReq req) {
        return Result.ok(allocationService.create(req));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "调拨单列表")
    @GetMapping
    public Result<PageResult<AllocationVO>> list(@Valid @ModelAttribute AllocationQuery query) {
        return Result.ok(allocationService.list(query));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "调拨单详情（含明细）")
    @GetMapping("/{id}")
    public Result<AllocationDetailVO> detail(@PathVariable Long id) {
        return Result.ok(allocationService.detail(id));
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "ALLOCATION", action = "DISPATCH", target = "#id")
    @Operation(summary = "调拨出库（逐袋，可带 finish 点出库完成）")
    @PostMapping("/{id}/dispatch")
    public Result<BatchResult> dispatch(@PathVariable Long id, @RequestBody DispatchReq req) {
        return Result.ok(allocationService.dispatch(id, req));
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "ALLOCATION", action = "RECEIVE", target = "#id")
    @Operation(summary = "调拨核收（逐袋）")
    @PostMapping("/{id}/receive")
    public Result<BatchResult> receive(@PathVariable Long id, @RequestBody BagCodesReq req) {
        return Result.ok(allocationService.receive(id, req.bagCodes()));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "ALLOCATION", action = "CANCEL", target = "#id")
    @Operation(summary = "取消调拨单（仅未出库）")
    @PostMapping("/{id}/cancel")
    public Result<Void> cancel(@PathVariable Long id) {
        allocationService.cancel(id);
        return Result.ok(null);
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "ALLOCATION", action = "CONFIRM_LOST", target = "#id")
    @Operation(summary = "确认在途遗失（逐袋）")
    @PostMapping("/{id}/lost")
    public Result<BatchResult> lost(@PathVariable Long id, @RequestBody BagCodesReq req) {
        return Result.ok(allocationService.lost(id, req.bagCodes()));
    }
}
