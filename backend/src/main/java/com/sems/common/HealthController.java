package com.sems.common;

import com.sems.security.RequireRole;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 健康检查（基线第 6 章）：不包 Result，只返回 {"status":"UP"}，不暴露版本。 */
@Tag(name = "健康检查")
@RestController
@RequestMapping("/api")
public class HealthController {

    @RequireRole(anonymous = true)
    @Operation(summary = "健康检查")
    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }
}
