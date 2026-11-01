package com.sems.audit;

import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 审计日志查询，只读；不提供修改、删除接口（SDS 7.6.7）。 */
@Tag(name = "审计")
@RestController
@RequestMapping("/api/v1/audit-logs")
public class AuditLogController {

    private final AuditQueryService auditQueryService;

    public AuditLogController(AuditQueryService auditQueryService) {
        this.auditQueryService = auditQueryService;
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "审计日志查询")
    @GetMapping
    public Result<PageResult<AuditLogVO>> list(@Valid @ModelAttribute AuditLogQuery query) {
        return Result.ok(auditQueryService.list(query));
    }
}
