package com.sems.module.recycle.rules;

import com.sems.statemachine.TransitionPayload;

/** 回收确认载荷（T06/T07/T08）。remark 为站管填写的备注，可为空。 */
public record RecyclePayload(String remark) implements TransitionPayload {
}
