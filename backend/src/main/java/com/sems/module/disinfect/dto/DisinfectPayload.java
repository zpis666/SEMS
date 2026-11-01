package com.sems.module.disinfect.dto;

import com.sems.statemachine.TransitionPayload;

/** T09/T10 载荷：每只袋一份，缺陷说明按袋区分。 */
public record DisinfectPayload(
        String batchNo,
        DisinfectMethod method,
        DisinfectResult result,
        String defectDesc) implements TransitionPayload {
}
