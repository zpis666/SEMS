package com.sems.statemachine;

import static com.sems.statemachine.StockDirection.IN;
import static com.sems.statemachine.StockDirection.NONE;
import static com.sems.statemachine.StockDirection.OUT;

/** 袋事件（16 个，基线 4.3，SDS 3.4.1）。方向见基线 4.3 末段。 */
public enum BagEvent {

    CREATE(NONE),
    STOCK_IN(IN),
    BORROW(OUT),
    CANCEL(NONE),
    START_USE(NONE),
    DECLARE_RETURN(NONE),
    RECYCLE(IN),
    RECYCLE_UNUSED(IN),
    DISINFECT_PASS(NONE),
    DISINFECT_FAIL(NONE),
    REPAIR(NONE),
    REPAIR_DONE(NONE),
    SCRAP(OUT),
    TRANSFER_OUT(OUT),
    TRANSFER_IN(IN),
    CONFIRM_LOST(NONE);

    private final StockDirection stockDirection;

    BagEvent(StockDirection stockDirection) {
        this.stockDirection = stockDirection;
    }

    public StockDirection stockDirection() {
        return stockDirection;
    }
}
