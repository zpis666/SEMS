package com.sems.module.disinfect.controller;

import com.sems.audit.AuditLog;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.disinfect.dto.DisinfectBatchVO;
import com.sems.module.disinfect.dto.DisinfectQuery;
import com.sems.module.disinfect.dto.DisinfectRecordVO;
import com.sems.module.disinfect.dto.DisinfectReq;
import com.sems.module.disinfect.service.DisinfectService;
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

@Tag(name = "消毒")
@RestController
@RequestMapping("/api/v1/disinfections")
public class DisinfectController {

    private final DisinfectService disinfectService;

    public DisinfectController(DisinfectService disinfectService) {
        this.disinfectService = disinfectService;
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "DISINFECT", action = "SUBMIT")
    @Operation(summary = "消毒登记（逐袋结果，T09/T10）")
    @PostMapping
    public Result<DisinfectBatchVO> submit(@Valid @RequestBody DisinfectReq req) {
        return Result.ok(disinfectService.submit(req));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "消毒记录查询")
    @GetMapping
    public Result<PageResult<DisinfectRecordVO>> list(@Valid @ModelAttribute DisinfectQuery query) {
        return Result.ok(disinfectService.list(query));
    }
}
