package com.sems.statemachine;

import java.util.List;

/** 各业务模块实现此接口注册转移规则（SDS 3.4.3）。statemachine 不依赖 module.*。 */
public interface TransitionRuleProvider {

    List<TransitionRule> rules();
}
