package com.sems.module.stockrecord.controller;

import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.stockrecord.dto.StockRecordQuery;
import com.sems.module.stockrecord.dto.StockRecordVO;
import com.sems.module.stockrecord.service.StockRecordService;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "出入库")
@RestController
@RequestMapping("/api/v1/stock-records")
public class StockRecordController {

    private final StockRecordService stockRecordService;

    public StockRecordController(StockRecordService stockRecordService) {
        this.stockRecordService = stockRecordService;
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "出入库流水查询")
    @GetMapping
    public Result<PageResult<StockRecordVO>> list(@Valid @ModelAttribute StockRecordQuery query) {
        return Result.ok(stockRecordService.list(query));
    }
}
