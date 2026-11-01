package com.sems.module.allocation.dto;

import com.sems.statemachine.TransitionPayload;

/** T14/T15/T17 载荷：所属调拨单。 */
public record AllocationPayload(Long allocationId) implements TransitionPayload {
}
