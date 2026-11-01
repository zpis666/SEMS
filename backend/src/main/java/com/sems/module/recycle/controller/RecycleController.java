package com.sems.module.recycle.controller;

import com.sems.audit.AuditLog;
import com.sems.common.BatchResult;
import com.sems.common.Result;
import com.sems.module.recycle.dto.PendingRecycleVO;
import com.sems.module.recycle.dto.RecycleReq;
import com.sems.module.recycle.service.RecycleService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 回收确认（A38、A39）。 */
@Tag(name = "回收")
@RestController
@RequestMapping("/api/v1/recycles")
public class RecycleController {

    private final RecycleService recycleService;

    public RecycleController(RecycleService recycleService) {
        this.recycleService = recycleService;
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "RECYCLE", action = "CONFIRM")
    @Operation(summary = "批量回收确认（按袋状态路由 T06~T08）")
    @PostMapping
    public Result<BatchResult> recycle(@Valid @RequestBody RecycleReq req) {
        return Result.ok(recycleService.recycle(req));
    }

    @RequireRole(Role.STATION_ADMIN)
    @Operation(summary = "本站待回收清单")
    @GetMapping("/pending")
    public Result<List<PendingRecycleVO>> pending() {
        return Result.ok(recycleService.pending());
    }
}
