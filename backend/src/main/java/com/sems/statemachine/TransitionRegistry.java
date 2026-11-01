package com.sems.statemachine;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 转移规则注册表（SDS 3.4.3）。启动时重复注册直接失败（fail-fast）。
 */
@Component
public class TransitionRegistry {

    private final Map<BagStatus, Map<BagEvent, TransitionRule>> table = new EnumMap<>(BagStatus.class);
    private final List<TransitionRule> all = new ArrayList<>();
    private TransitionRule createRule;

    @Autowired
    public TransitionRegistry(ObjectProvider<TransitionRuleProvider> providers) {
        this(providers.orderedStream().toList());
    }

    public TransitionRegistry(List<TransitionRuleProvider> providers) {
        providers.forEach(p -> p.rules().forEach(this::register));
    }

    private void register(TransitionRule rule) {
        // "无前态 ⇔ CREATE" 由 TransitionRule.Builder.build() 保证，这里只查重复
        if (rule.getFrom() == null) {
            if (createRule != null) {
                throw new IllegalStateException("重复注册 " + rule.getId());
            }
            createRule = rule;
        } else {
            Map<BagEvent, TransitionRule> byEvent =
                    table.computeIfAbsent(rule.getFrom(), k -> new EnumMap<>(BagEvent.class));
            if (byEvent.putIfAbsent(rule.getEvent(), rule) != null) {
                throw new IllegalStateException("重复注册 (" + rule.getFrom() + "," + rule.getEvent() + ")");
            }
        }
        all.add(rule);
    }

    /** from 为 null 仅用于 CREATE。 */
    public Optional<TransitionRule> find(BagStatus from, BagEvent event) {
        if (event == BagEvent.CREATE) {
            return Optional.ofNullable(createRule);
        }
        if (from == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(table.getOrDefault(from, Map.of()).get(event));
    }

    /** 规则条数（基线 4.3：合法组合 20 个）。 */
    public int size() {
        return all.size();
    }

    public List<TransitionRule> allRules() {
        return List.copyOf(all);
    }
}
