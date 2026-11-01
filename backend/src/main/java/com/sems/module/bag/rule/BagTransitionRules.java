package com.sems.module.bag.rule;

import com.sems.module.station.service.StationService;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.CreateBagPayload;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import org.springframework.stereotype.Component;

import java.util.List;

/** 袋档案规则：T00 建档、T01 新袋入库（SDS 5.4.2、5.4.3）。 */
@Component
public class BagTransitionRules implements TransitionRuleProvider {

    private final StationService stationService;
    private final DataScopeChecker dataScope;

    public BagTransitionRules(StationService stationService, DataScopeChecker dataScope) {
        this.stationService = stationService;
        this.dataScope = dataScope;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(create(), stockIn());
    }

    /** T00 建档：无前态 → PENDING_IN，目标站点须启用（4009）。 */
    private TransitionRule create() {
        return TransitionRule.of("T00").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN)
                .guard(ctx -> stationService.requireEnabled(ctx.payload(CreateBagPayload.class).stationId()))
                .action(ctx -> ctx.pushes().add(PushMessage.dashboardChanged()))
                .build();
    }

    /** T01 新袋入库：PENDING_IN → IDLE，袋须属本站（2002），本站库存 +1。 */
    private TransitionRule stockIn() {
        return TransitionRule.of("T01").event(BagEvent.STOCK_IN).from(BagStatus.PENDING_IN).to(BagStatus.IDLE)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> dataScope.requireOwnStation(ctx.bag().stationId()))
                .action(ctx -> {
                    ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), 1)))
                .build();
    }
}
