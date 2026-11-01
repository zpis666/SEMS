package com.sems.module.user.controller;

import com.sems.audit.AuditLog;
import com.sems.common.PageResult;
import com.sems.common.Result;
import com.sems.module.user.dto.ChangePasswordReq;
import com.sems.module.user.dto.CreateUserReq;
import com.sems.module.user.dto.UpdateProfileReq;
import com.sems.module.user.dto.UpdateStatusReq;
import com.sems.module.user.dto.UpdateUserReq;
import com.sems.module.user.dto.UserCreatedVO;
import com.sems.module.user.dto.UserListQuery;
import com.sems.module.user.dto.UserVO;
import com.sems.module.user.service.UserService;
import com.sems.security.CurrentUser;
import com.sems.security.RequireRole;
import com.sems.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "用户")
@RestController
@RequestMapping("/api/v1/users")
public class UserController {


    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @Operation(summary = "本人信息")
    @GetMapping("/me")
    public Result<UserVO> me() {
        return Result.ok(userService.me(CurrentUser.require().userId()));
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @AuditLog(module = "USER", action = "UPDATE_PROFILE")
    @Operation(summary = "修改昵称")
    @PutMapping("/me")
    public Result<Void> updateMe(@Valid @RequestBody UpdateProfileReq req) {
        userService.updateProfile(CurrentUser.require().userId(), req);
        return Result.ok(null);
    }

    @RequireRole({Role.USER, Role.STATION_ADMIN, Role.PLATFORM_ADMIN})
    @AuditLog(module = "USER", action = "CHANGE_PASSWORD")
    @Operation(summary = "修改密码（吊销全部旧令牌）")
    @PutMapping("/me/password")
    public Result<Void> changePassword(@Valid @RequestBody ChangePasswordReq req) {
        userService.changePassword(CurrentUser.require().userId(), req);
        return Result.ok(null);
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @Operation(summary = "用户列表")
    @GetMapping
    public Result<PageResult<UserVO>> list(@Valid @ModelAttribute UserListQuery query) {
        return Result.ok(userService.list(query));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "USER", action = "CREATE")
    @Operation(summary = "创建站点管理员或平台管理员")
    @PostMapping
    public Result<UserCreatedVO> create(@Valid @RequestBody CreateUserReq req) {
        return Result.ok(userService.create(req));
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "USER", action = "UPDATE", target = "#id")
    @Operation(summary = "修改用户昵称、角色、绑定站点")
    @PutMapping("/{id}")
    public Result<Void> update(@PathVariable Long id, @Valid @RequestBody UpdateUserReq req) {
        userService.update(CurrentUser.require().userId(), id, req);
        return Result.ok(null);
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "USER", action = "CHANGE_STATUS", target = "#id")
    @Operation(summary = "启用或禁用用户")
    @PutMapping("/{id}/status")
    public Result<Void> updateStatus(@PathVariable Long id, @Valid @RequestBody UpdateStatusReq req) {
        userService.updateStatus(CurrentUser.require().userId(), id, req.status());
        return Result.ok(null);
    }

    @RequireRole(Role.PLATFORM_ADMIN)
    @AuditLog(module = "USER", action = "RESET_PASSWORD", target = "#id")
    @Operation(summary = "重置为随机初始密码")
    @PostMapping("/{id}/password-reset")
    public Result<UserCreatedVO> resetPassword(@PathVariable Long id) {
        return Result.ok(userService.resetPassword(id));
    }
}
