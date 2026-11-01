package com.sems.statemachine;

import com.sems.security.LoginUser;
import com.sems.security.Role;

/** 状态机操作人（SDS 3.4.2）。状态机只认这个值对象，不依赖 HTTP 层。 */
public record Operator(Long userId, Role role, Long stationId) {

    public static Operator of(LoginUser user) {
        return new Operator(user.userId(), user.role(), user.stationId());
    }
}
