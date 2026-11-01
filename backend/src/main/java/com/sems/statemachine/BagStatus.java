package com.sems.statemachine;

/** 袋状态（8 个，基线 4.1，SDS 3.4.1）。 */
public enum BagStatus {

    PENDING_IN("待入库", false, false),
    IDLE("空闲", true, false),
    DELIVERING("配送中", false, false),
    RECYCLING("回收消毒中", false, false),
    TRANSFERRING("调拨在途", false, false),
    REPAIRING("维修中", false, false),
    SCRAPPED("报废", false, true),
    LOST("丢失", false, true);

    private final String label;
    private final boolean countedInStock;
    private final boolean terminal;

    BagStatus(String label, boolean countedInStock, boolean terminal) {
        this.label = label;
        this.countedInStock = countedInStock;
        this.terminal = terminal;
    }

    public String getLabel() {
        return label;
    }

    /** 是否计入站点可用库存（仅 IDLE）。 */
    public boolean isCountedInStock() {
        return countedInStock;
    }

    /** 业务上不再参与取用（SCRAPPED、LOST；LOST 可被 T08 找回）。 */
    public boolean isTerminal() {
        return terminal;
    }
}
