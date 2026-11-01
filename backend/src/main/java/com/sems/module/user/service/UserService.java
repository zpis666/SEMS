package com.sems.module.user.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.MaskUtils;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.module.user.dto.ChangePasswordReq;
import com.sems.module.user.dto.CreateUserReq;
import com.sems.module.user.dto.UpdateProfileReq;
import com.sems.module.user.dto.UpdateUserReq;
import com.sems.module.user.dto.UserCreatedVO;
import com.sems.module.user.dto.UserListQuery;
import com.sems.module.user.dto.UserVO;
import com.sems.module.user.entity.SysUser;
import com.sems.module.user.mapper.SysUserMapper;
import com.sems.security.PasswordService;
import com.sems.security.Role;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;

/**
 * 用户业务（SDS 5.1.2）。账号变更统一经 bumpTokenVersion 吊销旧令牌。
 */
@Service
public class UserService {

    static final String STATUS_ENABLED = "ENABLED";
    static final String STATUS_DISABLED = "DISABLED";

    private final SysUserMapper userMapper;
    private final StationMapper stationMapper;
    private final PasswordService passwordService;
    private final SemsProperties props;

    public UserService(SysUserMapper userMapper, StationMapper stationMapper, PasswordService passwordService,
                       SemsProperties props) {
        this.userMapper = userMapper;
        this.stationMapper = stationMapper;
        this.passwordService = passwordService;
        this.props = props;
    }

    /** A05 本人信息（完整手机号）。 */
    public UserVO me(Long userId) {
        return UserVO.of(findOrThrow(userId), false);
    }

    /** A06 修改昵称。不递增 token_version。 */
    public void updateProfile(Long userId, UpdateProfileReq req) {
        String nickname = normalizeNickname(req.nickname());
        userMapper.update(null, new LambdaUpdateWrapper<SysUser>()
                .eq(SysUser::getId, userId)
                .set(SysUser::getNickname, nickname));
    }

    /** A07 修改密码：校验旧密码，成功后清除首次登录标记并吊销全部旧令牌。 */
    @Transactional
    public void changePassword(Long userId, ChangePasswordReq req) {
        SysUser user = findOrThrow(userId);
        if (!passwordService.matches(req.oldPassword(), user.getPasswordHash())) {
            throw new BizException(ErrorCode.BAD_CREDENTIALS);
        }
        if (req.oldPassword().equals(req.newPassword())) {
            throw new BizException(ErrorCode.PARAM_INVALID, "新密码不能与旧密码相同");
        }
        var update = new SysUser();
        update.setId(userId);
        update.setPasswordHash(passwordService.hash(req.newPassword()));
        update.setMustChangePassword(false);
        userMapper.updateById(update);
        bumpTokenVersion(userId);
    }

    /** A08 用户列表（平台）。手机号掩码。 */
    public PageResult<UserVO> list(UserListQuery query) {
        Page<SysUser> page = query.toPage(props.getPage().getMaxSize());
        var wrapper = new LambdaQueryWrapper<SysUser>()
                .eq(query.getRole() != null, SysUser::getRole, query.getRole() == null ? null : query.getRole().name())
                .eq(query.getStatus() != null, SysUser::getStatus, query.getStatus())
                .likeRight(query.getPhone() != null, SysUser::getPhone, query.getPhone())
                .orderByAsc(SysUser::getId);
        userMapper.selectPage(page, wrapper);
        List<UserVO> records = page.getRecords().stream().map(u -> UserVO.of(u, true)).toList();
        return PageResult.of(page, records);
    }

    /** A09 创建站管或平台管理员；初始密码只在响应中返回一次。 */
    @Transactional
    public UserCreatedVO create(CreateUserReq req) {
        if (req.role() != Role.STATION_ADMIN && req.role() != Role.PLATFORM_ADMIN) {
            throw new BizException(ErrorCode.PARAM_INVALID, "只能创建站点管理员或平台管理员");
        }
        Long stationId = resolveStationId(req.role(), req.stationId());
        assertPhoneFree(req.phone());

        String initialPassword = passwordService.randomInitialPassword();
        var user = new SysUser();
        user.setPhone(req.phone());
        user.setPasswordHash(passwordService.hash(initialPassword));
        user.setNickname(normalizeNickname(req.nickname()));
        user.setRole(req.role().name());
        user.setStationId(stationId);
        user.setStatus(STATUS_ENABLED);
        user.setTokenVersion(0);
        user.setMustChangePassword(true);
        userMapper.insert(user);
        return new UserCreatedVO(user.getId(), MaskUtils.maskPhone(req.phone()), initialPassword);
    }

    /** A10 修改昵称、角色、绑定站点。角色或站点变化时吊销旧令牌；不得改自己的角色。 */
    @Transactional
    public void update(Long operatorId, Long userId, UpdateUserReq req) {
        SysUser target = findOrThrow(userId);
        if (Objects.equals(operatorId, userId) && !req.role().name().equals(target.getRole())) {
            throw new BizException(ErrorCode.PARAM_INVALID, "不能修改自己的角色");
        }
        Long stationId = resolveStationId(req.role(), req.stationId());
        boolean scopeChanged = !req.role().name().equals(target.getRole())
                || !Objects.equals(stationId, target.getStationId());

        // 站点字段需显式写 NULL，updateById 会跳过 null，故用 UpdateWrapper
        userMapper.update(null, new LambdaUpdateWrapper<SysUser>()
                .eq(SysUser::getId, userId)
                .set(SysUser::getNickname, normalizeNickname(req.nickname()))
                .set(SysUser::getRole, req.role().name())
                .set(SysUser::getStationId, stationId));
        if (scopeChanged) {
            bumpTokenVersion(userId);
        }
    }

    /** A11 启用 / 禁用（token_version+1）；不得禁用自己。 */
    @Transactional
    public void updateStatus(Long operatorId, Long userId, String status) {
        if (Objects.equals(operatorId, userId)) {
            throw new BizException(ErrorCode.PARAM_INVALID, "不能修改自己的账号状态");
        }
        findOrThrow(userId);
        userMapper.update(null, new LambdaUpdateWrapper<SysUser>()
                .eq(SysUser::getId, userId)
                .set(SysUser::getStatus, status));
        bumpTokenVersion(userId);
    }

    /** A12 重置为随机初始密码（响应一次），须首次登录改密。 */
    @Transactional
    public UserCreatedVO resetPassword(Long userId) {
        SysUser target = findOrThrow(userId);
        String initialPassword = passwordService.randomInitialPassword();
        var update = new SysUser();
        update.setId(userId);
        update.setPasswordHash(passwordService.hash(initialPassword));
        update.setMustChangePassword(true);
        userMapper.updateById(update);
        bumpTokenVersion(userId);
        return new UserCreatedVO(userId, MaskUtils.maskPhone(target.getPhone()), initialPassword);
    }

    /** 账号吊销统一入口：token_version+1，下一次请求即回源失效（基线 10）。 */
    public void bumpTokenVersion(Long userId) {
        userMapper.update(null, new LambdaUpdateWrapper<SysUser>()
                .setSql("token_version = token_version + 1")
                .eq(SysUser::getId, userId));
    }

    /** 角色为站管时必须绑定存在且启用的站点（3002 / 4009）；其他角色站点置空。 */
    private Long resolveStationId(Role role, Long stationId) {
        if (role != Role.STATION_ADMIN) {
            return null;
        }
        if (stationId == null) {
            throw new BizException(ErrorCode.PARAM_INVALID, "站点管理员必须绑定站点");
        }
        Station station = stationMapper.selectById(stationId);
        if (station == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "站点不存在");
        }
        if (!"ENABLED".equals(station.getStatus())) {
            throw new BizException(ErrorCode.STATION_DISABLED);
        }
        return stationId;
    }

    private void assertPhoneFree(String phone) {
        Long count = userMapper.selectCount(new LambdaQueryWrapper<SysUser>().eq(SysUser::getPhone, phone));
        if (count != null && count > 0) {
            throw new BizException(ErrorCode.ALREADY_EXISTS, "手机号已存在");
        }
    }

    private SysUser findOrThrow(Long userId) {
        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "用户不存在");
        }
        return user;
    }

    private static String normalizeNickname(String nickname) {
        String trimmed = nickname == null ? "" : nickname.trim();
        if (trimmed.isEmpty() || trimmed.length() > 20) {
            throw new BizException(ErrorCode.PARAM_INVALID, "昵称须为 1~20 个字符");
        }
        return trimmed;
    }
}
