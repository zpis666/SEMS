package com.sems.module.auth.controller;

import com.sems.common.Result;
import com.sems.module.auth.dto.LoginReq;
import com.sems.module.auth.dto.LoginVO;
import com.sems.module.auth.dto.RegisterReq;
import com.sems.module.auth.service.AuthService;
import com.sems.module.auth.service.CaptchaService.Captcha;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "认证")
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @RequireRole(anonymous = true)
    @Operation(summary = "获取图形验证码")
    @GetMapping("/captcha")
    public Result<Captcha> captcha(HttpServletRequest request) {
        return Result.ok(authService.createCaptcha(request));
    }

    @RequireRole(anonymous = true)
    @Operation(summary = "注册")
    @PostMapping("/register")
    public Result<Void> register(@Valid @RequestBody RegisterReq req, HttpServletRequest request) {
        authService.register(req, request);
        return Result.ok(null);
    }

    @RequireRole(anonymous = true)
    @Operation(summary = "登录")
    @PostMapping("/login")
    public Result<LoginVO> login(@Valid @RequestBody LoginReq req, HttpServletRequest request) {
        return Result.ok(authService.login(req, request));
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @Operation(summary = "登出")
    @PostMapping("/logout")
    public Result<Void> logout(HttpServletRequest request) {
        authService.logout(request);
        return Result.ok(null);
    }
}
