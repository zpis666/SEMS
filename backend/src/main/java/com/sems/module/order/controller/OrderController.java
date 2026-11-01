package com.sems.module.order.controller;

import com.sems.audit.AuditLog;
import com.sems.common.Result;
import com.sems.module.order.dto.BorrowReq;
import com.sems.module.order.dto.MyOrderPageVO;
import com.sems.module.order.dto.OrderDetailVO;
import com.sems.module.order.dto.OrderQuery;
import com.sems.module.order.dto.OrderVO;
import com.sems.module.order.dto.ReturnReq;
import com.sems.module.order.dto.StartReq;
import com.sems.module.order.service.OrderService;
import com.sems.security.RateLimit;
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

/** 用户侧订单动作（A30~A35）。 */
@Tag(name = "订单（用户侧）")
@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {

    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    @RequireRole(Role.USER)
    @RateLimit(scope = "borrow", key = RateLimit.Key.USER)
    @AuditLog(module = "ORDER", action = "BORROW")
    @Operation(summary = "扫码取袋")
    @PostMapping
    public Result<OrderVO> borrow(@Valid @RequestBody BorrowReq req) {
        return Result.ok(orderService.borrow(req));
    }

    @RequireRole(Role.USER)
    @AuditLog(module = "ORDER", action = "CANCEL", target = "#orderNo")
    @Operation(summary = "撤回取袋")
    @PostMapping("/{orderNo}/cancel")
    public Result<Void> cancel(@PathVariable String orderNo) {
        orderService.cancel(orderNo);
        return Result.ok(null);
    }

    @RequireRole(Role.USER)
    @AuditLog(module = "ORDER", action = "START_USE", target = "#orderNo")
    @Operation(summary = "启用登记")
    @PostMapping("/{orderNo}/start")
    public Result<Void> start(@PathVariable String orderNo, @RequestBody StartReq req) {
        orderService.start(orderNo, req);
        return Result.ok(null);
    }

    @RequireRole(Role.USER)
    @AuditLog(module = "ORDER", action = "DECLARE_RETURN", target = "#orderNo")
    @Operation(summary = "申报归还")
    @PostMapping("/{orderNo}/return")
    public Result<Void> declareReturn(@PathVariable String orderNo, @Valid @RequestBody ReturnReq req) {
        orderService.declareReturn(orderNo, req);
        return Result.ok(null);
    }

    @RequireRole(Role.USER)
    @Operation(summary = "我的订单（分页，含在持袋数）")
    @GetMapping("/mine")
    public Result<MyOrderPageVO> mine(@Valid @ModelAttribute OrderQuery query) {
        return Result.ok(orderService.mine(query));
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @Operation(summary = "订单详情（含袋流转时间线）")
    @GetMapping("/{orderNo}")
    public Result<OrderDetailVO> detail(@PathVariable String orderNo) {
        return Result.ok(orderService.detail(orderNo));
    }
}
