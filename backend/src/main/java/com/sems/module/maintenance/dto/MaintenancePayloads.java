package com.sems.module.maintenance.dto;

import com.sems.statemachine.TransitionPayload;

/** 维修、报废转移的载荷（T11、T12、T13），由 MaintenanceService 构造，只在本模块规则中读取。 */
public final class MaintenancePayloads {

    private MaintenancePayloads() {
    }

    /** T11 报修：破损描述。 */
    public record Repair(String description) implements TransitionPayload {
    }

    /** T12 修复完成：备注可空。 */
    public record RepairDone(String remark) implements TransitionPayload {
    }

    /** T13 报废：原因。 */
    public record Scrap(String reason) implements TransitionPayload {
    }
}
