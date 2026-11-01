package com.sems.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import org.springframework.stereotype.Component;

import java.util.Objects;

/**
 * 数据权限统一校验（SDS 4.5）。水平越权失败统一 2002，由全局异常处理器审计。
 * 各 Service 不得自行拼装判断。
 */
@Component
public class DataScopeChecker {

    /** 用户订单等仅本人可访问的数据。 */
    public void requireSelf(Long ownerUserId) {
        LoginUser user = CurrentUser.require();
        if (!Objects.equals(user.userId(), ownerUserId)) {
            throw new BizException(ErrorCode.FORBIDDEN_DATA);
        }
    }

    /**
     * 站管操作的站点归属：平台管理员全平台放行（只读查看类接口），站管须绑定同一站点。
     * 普通用户一律 2002。
     */
    public void requireOwnStation(Long stationId) {
        LoginUser user = CurrentUser.require();
        if (user.role() == Role.PLATFORM_ADMIN) {
            return;
        }
        if (user.role() != Role.STATION_ADMIN || !Objects.equals(user.stationId(), stationId)) {
            throw new BizException(ErrorCode.FORBIDDEN_DATA);
        }
    }

    public boolean isPlatform() {
        return CurrentUser.require().role() == Role.PLATFORM_ADMIN;
    }

    /** 站管返回本站 id（查询须强制追加此过滤）；平台返回 null 表示不过滤。 */
    public Long stationScopeOrNull() {
        LoginUser user = CurrentUser.require();
        return user.role() == Role.PLATFORM_ADMIN ? null : user.stationId();
    }
}
