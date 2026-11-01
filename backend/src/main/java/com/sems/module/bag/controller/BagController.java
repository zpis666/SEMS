package com.sems.module.bag.controller;

import com.sems.audit.AuditLog;
import com.sems.common.BatchResult;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.common.ValidBagCode;
import com.sems.module.bag.dto.BagDetailVO;
import com.sems.module.bag.dto.BagListQuery;
import com.sems.module.bag.dto.BagListVO;
import com.sems.module.bag.dto.BagTraceVO;
import com.sems.module.bag.dto.BatchCreateReq;
import com.sems.module.bag.dto.BatchCreatedVO;
import com.sems.module.bag.dto.StockInReq;
import com.sems.module.bag.service.BagService;
import com.sems.security.RateLimit;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.time.Duration;
import java.util.List;

@Tag(name = "快递袋")
@Validated
@RestController
@RequestMapping("/api/v1")
public class BagController {

    private final BagService bagService;

    public BagController(BagService bagService) {
        this.bagService = bagService;
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "BAG", action = "BATCH_CREATE")
    @Operation(summary = "批量建档（T00），生成袋码")
    @PostMapping("/bags/batch")
    public Result<BatchCreatedVO> batchCreate(@Valid @RequestBody BatchCreateReq req) {
        return Result.ok(bagService.batchCreate(req));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "袋台账（站管限本站）")
    @GetMapping("/bags")
    public Result<PageResult<BagListVO>> list(@Valid @ModelAttribute BagListQuery query) {
        return Result.ok(bagService.list(query));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "BAG", action = "DOWNLOAD_QRCODE", target = "#batchNo")
    @Operation(summary = "按建档批次下载二维码 ZIP")
    @GetMapping("/bags/qrcodes")
    public ResponseEntity<StreamingResponseBody> batchQrcodes(
            @RequestParam("batchNo") @Pattern(regexp = "BB\\d{8}\\d{4}", message = "批次号格式不正确") String batchNo) {
        // 先完成校验与查询，错误仍以 JSON 返回；通过后才开始写响应流
        List<String> codes = bagService.batchCodes(batchNo);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + batchNo + ".zip\"")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(out -> bagService.writeBatchZip(codes, out));
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @RateLimit(scope = "scan", key = RateLimit.Key.USER)
    @Operation(summary = "扫码查袋（用户只返回最小信息）")
    @GetMapping("/bags/{bagCode}")
    public Result<BagDetailVO> detail(@ValidBagCode @PathVariable("bagCode") String bagCode) {
        return Result.ok(bagService.detail(bagCode));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "流转追溯时间线")
    @GetMapping("/bags/{bagCode}/trace")
    public Result<List<BagTraceVO>> trace(@ValidBagCode @PathVariable("bagCode") String bagCode) {
        return Result.ok(bagService.trace(bagCode));
    }

    @RequireRole({Role.PLATFORM_ADMIN, Role.STATION_ADMIN})
    @Operation(summary = "单袋二维码 PNG（错误时返回 JSON）")
    @GetMapping(value = "/bags/{bagCode}/qrcode")
    public ResponseEntity<byte[]> qrcode(@ValidBagCode @PathVariable("bagCode") String bagCode) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .contentType(MediaType.IMAGE_PNG)
                .body(bagService.qrcode(bagCode));
    }

    @RequireRole(Role.STATION_ADMIN)
    @AuditLog(module = "BAG", action = "STOCK_IN")
    @Operation(summary = "新袋入库（批量，T01）")
    @PostMapping("/bags/stock-in")
    public Result<BatchResult> stockIn(@Valid @RequestBody StockInReq req) {
        return Result.ok(bagService.stockIn(req.bagCodes()));
    }
}
