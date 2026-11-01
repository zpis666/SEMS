package com.sems.module.order.controller;

import com.sems.audit.AuditLog;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.order.dto.LostReq;
import com.sems.module.order.dto.OrderQuery;
import com.sems.module.order.dto.OrderVO;
import com.sems.module.order.service.OrderAdminService;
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

/** 订单管理侧（A36、A37）。 */
@Tag(name = "订单（管理侧）")
@RestController
@RequestMapping("/api/v1/orders")
public class OrderAdminController {

    private final OrderAdminService orderAdminService;

    public OrderAdminController(OrderAdminService orderAdminService) {
        this.orderAdminService = orderAdminService;
    }

    @RequireRole({Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @Operation(summary = "订单查询（站管限本站相关）")
    @GetMapping
    public Result<PageResult<OrderVO>> list(@Valid @ModelAttribute OrderQuery query) {
        return Result.ok(orderAdminService.list(query));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "ORDER", action = "CONFIRM_LOST", target = "#orderNo")
    @Operation(summary = "确认遗失")
    @PostMapping("/{orderNo}/lost")
    public Result<Void> confirmLost(@PathVariable String orderNo, @Valid @RequestBody LostReq req) {
        orderAdminService.confirmLost(orderNo, req);
        return Result.ok(null);
    }
}
