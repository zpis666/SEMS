package com.sems.module.stats.controller;

import com.sems.common.Result;
import com.sems.module.stats.dto.OverviewVO;
import com.sems.module.stats.dto.StationTurnoverVO;
import com.sems.module.stats.dto.StockDistributionVO;
import com.sems.module.stats.dto.TrendVO;
import com.sems.module.stats.service.StatsService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@Tag(name = "统计")
@RestController
@RequestMapping("/api/v1/stats")
public class StatsController {

    private final StatsService statsService;

    public StatsController(StatsService statsService) {
        this.statsService = statsService;
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "看板 KPI")
    @GetMapping("/overview")
    public Result<OverviewVO> overview() {
        return Result.ok(statsService.overview());
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "订单趋势（按天，取件/寄件/完成）")
    @GetMapping("/order-trend")
    public Result<TrendVO> orderTrend(@RequestParam(required = false) Integer days) {
        return Result.ok(statsService.orderTrend(days));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "各站库存分布（按状态堆叠）")
    @GetMapping("/stock-distribution")
    public Result<StockDistributionVO> stockDistribution() {
        return Result.ok(statsService.stockDistribution());
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "各站周转率")
    @GetMapping("/turnover")
    public Result<List<StationTurnoverVO>> turnover(@RequestParam(required = false) Integer days) {
        return Result.ok(statsService.turnover(days));
    }
}
