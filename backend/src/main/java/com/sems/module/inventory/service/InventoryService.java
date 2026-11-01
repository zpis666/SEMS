package com.sems.module.inventory.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.common.BatchExecutor;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.common.SerialNoGenerator;
import com.sems.config.SemsProperties;
import com.sems.module.bag.entity.Bag;
import com.sems.module.bag.mapper.BagMapper;
import com.sems.module.inventory.dto.InventoryCheckReq;
import com.sems.module.inventory.dto.InventoryCheckVO;
import com.sems.module.inventory.dto.InventoryDiff;
import com.sems.module.inventory.dto.InventoryDiff.ExtraItem;
import com.sems.module.inventory.dto.InventoryDiff.MissingItem;
import com.sems.module.inventory.dto.InventoryQuery;
import com.sems.module.inventory.entity.InventoryCheck;
import com.sems.module.inventory.mapper.InventoryCheckMapper;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.statemachine.BagStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** 库存盘点（A42、A43，SDS 5.3.4）。盘点只记录差异，不产生任何袋状态转移。 */
@Service
public class InventoryService {

    /** 实盘袋码在库中不存在时的 status 取值（SDS 5.3.4）。 */
    public static final String NOT_FOUND = "NOT_FOUND";

    private final BagMapper bagMapper;
    private final InventoryCheckMapper checkMapper;
    private final BatchExecutor batchExecutor;
    private final SerialNoGenerator serialNoGenerator;
    private final DataScopeChecker scope;
    private final ObjectMapper objectMapper;
    private final SemsProperties props;
    private final Clock clock;

    public InventoryService(BagMapper bagMapper, InventoryCheckMapper checkMapper, BatchExecutor batchExecutor,
                            SerialNoGenerator serialNoGenerator, DataScopeChecker scope, ObjectMapper objectMapper,
                            SemsProperties props, Clock clock) {
        this.bagMapper = bagMapper;
        this.checkMapper = checkMapper;
        this.batchExecutor = batchExecutor;
        this.serialNoGenerator = serialNoGenerator;
        this.scope = scope;
        this.objectMapper = objectMapper;
        this.props = props;
        this.clock = clock;
    }

    public InventoryCheckVO submit(InventoryCheckReq req) {
        batchExecutor.validateCodes(req.bagCodes());
        LoginUser user = CurrentUser.require();
        Long stationId = user.stationId();

        Set<String> actual = new LinkedHashSet<>(req.bagCodes());
        Set<String> book = bookCodes(stationId);
        InventoryDiff diff = diff(book, actual, lookupExtras(book, actual));

        InventoryCheck check = new InventoryCheck();
        check.setCheckNo(serialNoGenerator.next("IC", checkMapper::selectMaxCheckNo));
        check.setStationId(stationId);
        check.setBookCount(book.size());
        check.setActualCount(actual.size());
        check.setDiffCount(diff.missing().size() + diff.extra().size());
        check.setDiffDetail(toJson(diff));
        check.setRemark(req.remark());
        check.setOperatorId(user.userId());
        check.setCreatedAt(LocalDateTime.now(clock));
        checkMapper.insert(check);
        return toVO(check, diff);
    }

    public PageResult<InventoryCheckVO> list(InventoryQuery q) {
        Long scopeStation = scope.stationScopeOrNull();
        Long stationId = scopeStation != null ? scopeStation : q.getStationId();

        LambdaQueryWrapper<InventoryCheck> w = new LambdaQueryWrapper<InventoryCheck>()
                .eq(stationId != null, InventoryCheck::getStationId, stationId)
                .orderByDesc(InventoryCheck::getCreatedAt)
                .orderByDesc(InventoryCheck::getId);
        Page<InventoryCheck> page = checkMapper.selectPage(q.toPage(props.getPage().getMaxSize()), w);
        return PageResult.of(page, page.getRecords().stream()
                .map(c -> toVO(c, fromJson(c.getDiffDetail())))
                .toList());
    }

    /**
     * 盘点差异计算（纯函数，便于单测）。
     *
     * @param book    账面：本站 IDLE 袋码
     * @param actual  实盘：请求去重后的袋码
     * @param dbBags  实盘中不在账面的袋码在库中的状态，不存在的袋码可缺省
     */
    public static InventoryDiff diff(Set<String> book, Collection<String> actual, Map<String, Bag> dbBags) {
        Set<String> actualSet = new LinkedHashSet<>(actual);
        List<MissingItem> missing = book.stream()
                .filter(code -> !actualSet.contains(code))
                .map(MissingItem::new)
                .toList();
        List<ExtraItem> extra = actualSet.stream()
                .filter(code -> !book.contains(code))
                .map(code -> {
                    Bag bag = dbBags.get(code);
                    if (bag == null) {
                        return new ExtraItem(code, NOT_FOUND, null);
                    }
                    return new ExtraItem(code, bag.getStatus().name(), bag.getStationId());
                })
                .toList();
        return new InventoryDiff(missing, extra);
    }

    private Set<String> bookCodes(Long stationId) {
        return bagMapper.selectList(new LambdaQueryWrapper<Bag>()
                        .select(Bag::getBagCode)
                        .eq(Bag::getStationId, stationId)
                        .eq(Bag::getStatus, BagStatus.IDLE))
                .stream()
                .map(Bag::getBagCode)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    /** 盘盈候选（实盘中不在账面的袋码）的库中状态；无候选时不查库，避免空 IN。 */
    private Map<String, Bag> lookupExtras(Set<String> book, Set<String> actual) {
        List<String> candidates = actual.stream().filter(code -> !book.contains(code)).toList();
        if (candidates.isEmpty()) {
            return Collections.emptyMap();
        }
        return bagMapper.selectList(new LambdaQueryWrapper<Bag>().in(Bag::getBagCode, candidates))
                .stream()
                .collect(Collectors.toMap(Bag::getBagCode, b -> b, (a, b) -> a, LinkedHashMap::new));
    }

    private String toJson(InventoryDiff diff) {
        try {
            return objectMapper.writeValueAsString(diff);
        } catch (JsonProcessingException e) {
            throw new BizException(ErrorCode.INTERNAL_ERROR);
        }
    }

    private InventoryDiff fromJson(String json) {
        try {
            return objectMapper.readValue(json, InventoryDiff.class);
        } catch (JsonProcessingException e) {
            throw new BizException(ErrorCode.INTERNAL_ERROR);
        }
    }

    private static InventoryCheckVO toVO(InventoryCheck c, InventoryDiff diff) {
        return new InventoryCheckVO(c.getCheckNo(), c.getStationId(), c.getBookCount(), c.getActualCount(),
                c.getDiffCount(), diff, c.getRemark(), c.getCreatedAt());
    }
}
