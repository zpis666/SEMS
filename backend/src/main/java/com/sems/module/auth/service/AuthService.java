package com.sems.module.auth.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sems.audit.AuditEvent;
import com.sems.audit.AuditResult;
import com.sems.audit.AuditService;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.IpUtils;
import com.sems.common.MaskUtils;
import com.sems.config.SemsProperties;
import com.sems.module.auth.dto.LoginReq;
import com.sems.module.auth.dto.LoginVO;
import com.sems.module.auth.dto.RegisterReq;
import com.sems.module.auth.service.CaptchaService.Captcha;
import com.sems.module.user.entity.SysUser;
import com.sems.module.user.mapper.SysUserMapper;
import com.sems.security.JwtService;
import com.sems.security.PasswordService;
import com.sems.security.RateLimiter;
import com.sems.security.Role;
import com.sems.security.TokenBlacklist;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;

/** 认证业务（SDS 5.1.2）：登录顺序固定，失败统一文案防枚举。 */
@Service
public class AuthService {

    static final String FAIL_KEY_PREFIX = "sems:auth:fail:";
    static final String AUDIT_MODULE = "AUTH";
    private static final int USER_AGENT_MAX = 255;
    private static final int TARGET_MAX = 128;

    /** 用户不存在时对它做一次比对，抹平响应时间差（SDS 9.2）。 */
    private final String dummyHash;

    private final SysUserMapper userMapper;
    private final PasswordService passwordService;
    private final CaptchaService captchaService;
    private final RateLimiter rateLimiter;
    private final JwtService jwtService;
    private final TokenBlacklist tokenBlacklist;
    private final AuditService auditService;
    private final StringRedisTemplate redis;
    private final SemsProperties props;
    private final Clock clock;

    public AuthService(SysUserMapper userMapper, PasswordService passwordService, CaptchaService captchaService,
                       RateLimiter rateLimiter, JwtService jwtService, TokenBlacklist tokenBlacklist,
                       AuditService auditService, StringRedisTemplate redis, SemsProperties props, Clock clock) {
        this.userMapper = userMapper;
        this.passwordService = passwordService;
        this.captchaService = captchaService;
        this.rateLimiter = rateLimiter;
        this.jwtService = jwtService;
        this.tokenBlacklist = tokenBlacklist;
        this.auditService = auditService;
        this.redis = redis;
        this.props = props;
        this.clock = clock;
        this.dummyHash = passwordService.hash("sems-dummy-" + System.nanoTime());
    }

    /** A01 获取验证码（限流按 IP）。 */
    public Captcha createCaptcha(HttpServletRequest request) {
        rateLimiter.check("captcha", IpUtils.clientIp(request));
        return captchaService.generate();
    }

    /** A02 注册：只能得到 USER。 */
    @Transactional
    public void register(RegisterReq req, HttpServletRequest request) {
        if (!captchaService.verifyAndConsume(req.captchaId(), req.captchaCode())) {
            audit(request, "REGISTER", null, null, AuditResult.FAIL, ErrorCode.CAPTCHA_INVALID,
                    req.phone(), req);
            throw new BizException(ErrorCode.CAPTCHA_INVALID);
        }
        Long exists = userMapper.selectCount(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getPhone, req.phone()));
        if (exists != null && exists > 0) {
            audit(request, "REGISTER", null, null, AuditResult.FAIL, ErrorCode.ALREADY_EXISTS,
                    req.phone(), req);
            throw new BizException(ErrorCode.ALREADY_EXISTS, "手机号已注册");
        }

        var user = new SysUser();
        user.setPhone(req.phone());
        user.setPasswordHash(passwordService.hash(req.password()));
        user.setNickname(req.nickname().trim());
        user.setRole(Role.USER.name());
        user.setStatus("ENABLED");
        user.setTokenVersion(0);
        user.setMustChangePassword(false);
        userMapper.insert(user);
        audit(request, "REGISTER", user.getId(), Role.USER.name(), AuditResult.SUCCESS, null,
                req.phone(), req);
    }

    /** A03 登录。顺序：限流 → 验证码 → 锁定 → 查用户/比密码 → 禁用 → 签发。 */
    public LoginVO login(LoginReq req, HttpServletRequest request) {
        String ip = IpUtils.clientIp(request);
        rateLimiter.check("login", ip);

        // 验证码错误不计入账号失败次数，防止他人借此锁定账号
        if (!captchaService.verifyAndConsume(req.captchaId(), req.captchaCode())) {
            audit(request, "LOGIN", null, null, AuditResult.FAIL, ErrorCode.CAPTCHA_INVALID,
                    req.phone(), req);
            throw new BizException(ErrorCode.CAPTCHA_INVALID);
        }

        String failKey = FAIL_KEY_PREFIX + req.phone();
        if (failCount(failKey) >= props.getAuth().getMaxFail()) {
            audit(request, "LOGIN", null, null, AuditResult.FAIL, ErrorCode.ACCOUNT_LOCKED,
                    req.phone(), req);
            throw new BizException(ErrorCode.ACCOUNT_LOCKED);
        }

        SysUser user = userMapper.selectOne(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getPhone, req.phone()));
        if (user == null) {
            passwordService.matches(req.password(), dummyHash);
            recordFailure(failKey);
            audit(request, "LOGIN", null, null, AuditResult.FAIL, ErrorCode.BAD_CREDENTIALS,
                    req.phone(), req);
            throw new BizException(ErrorCode.BAD_CREDENTIALS);
        }
        if (!passwordService.matches(req.password(), user.getPasswordHash())) {
            recordFailure(failKey);
            audit(request, "LOGIN", user.getId(), user.getRole(), AuditResult.FAIL,
                    ErrorCode.BAD_CREDENTIALS, req.phone(), req);
            throw new BizException(ErrorCode.BAD_CREDENTIALS);
        }
        if ("DISABLED".equals(user.getStatus())) {
            audit(request, "LOGIN", user.getId(), user.getRole(), AuditResult.FAIL,
                    ErrorCode.ACCOUNT_DISABLED, req.phone(), req);
            throw new BizException(ErrorCode.ACCOUNT_DISABLED);
        }

        redis.delete(failKey);
        user.setLastLoginAt(LocalDateTime.now(clock));
        user.setLastLoginIp(ip);
        userMapper.updateById(user);

        JwtService.IssuedToken issued = jwtService.issue(user);
        audit(request, "LOGIN", user.getId(), user.getRole(), AuditResult.SUCCESS, null,
                req.phone(), req);
        var info = new LoginVO.UserInfo(user.getId(), user.getPhone(), user.getNickname(), user.getRole(),
                user.getStationId(), Boolean.TRUE.equals(user.getMustChangePassword()));
        return new LoginVO(issued.token(), issued.expiresIn(), info);
    }

    /** A04 登出：jti 入黑名单，TTL 为令牌剩余有效期。 */
    public void logout(HttpServletRequest request) {
        String token = request.getHeader("Authorization").substring("Bearer ".length()).trim();
        JwtService.TokenClaims claims = jwtService.parse(token);
        long remaining = Math.max(0, Duration.between(clock.instant(), claims.expiresAt()).getSeconds());
        tokenBlacklist.deny(claims.jti(), remaining);
        audit(request, "LOGOUT", claims.userId(), claims.role().name(), AuditResult.SUCCESS, null,
                null, null);
    }

    private int failCount(String failKey) {
        String value = redis.opsForValue().get(failKey);
        return value == null ? 0 : Integer.parseInt(value);
    }

    /** 每次失败重设 TTL 为锁定时长（C-10）。 */
    private void recordFailure(String failKey) {
        Long count = redis.opsForValue().increment(failKey);
        if (count != null) {
            redis.expire(failKey, Duration.ofMinutes(props.getAuth().getLockMinutes()));
        }
    }

    /** 认证审计直接写 AuditService：登录/注册/登出不加 @AuditLog，避免重复（SDS 7.6.2）。 */
    private void audit(HttpServletRequest request, String action, Long userId, String role, AuditResult result,
                       ErrorCode errorCode, String phone, Object params) {
        String target = phone == null ? null : MaskUtils.maskPhone(phone);
        String paramsMasked = params == null ? null : MaskUtils.maskParams(new Object[]{params});
        auditService.record(new AuditEvent(
                userId,
                role,
                AUDIT_MODULE,
                action,
                truncate(target, TARGET_MAX),
                request.getMethod(),
                request.getRequestURI(),
                paramsMasked,
                result,
                errorCode == null ? null : errorCode.getCode(),
                IpUtils.clientIp(request),
                truncate(request.getHeader("User-Agent"), USER_AGENT_MAX),
                0));
    }

    private static String truncate(String value, int max) {
        if (value == null || value.length() <= max) {
            return value;
        }
        return value.substring(0, max);
    }
}
