package com.sems.statemachine;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 状态机专用 Mapper（SQL 见 mapper/statemachine/StateMachineMapper.xml，只用 #{}）。
 * statemachine 包不依赖 module.*，因此这里只放状态机自身需要的读写。
 */
@Mapper
public interface StateMachineMapper {

    BagSnapshot selectBagByCode(@Param("bagCode") String bagCode);

    int insertBag(BagInsert bag);

    /** 条件更新（基线 4.5 第 4b 步）：影响行数 0 表示并发冲突。 */
    int casUpdate(@Param("id") Long id, @Param("from") BagStatus from, @Param("version") int version,
                  @Param("to") BagStatus to, @Param("stationId") Long stationId, @Param("delta") int delta);

    /** 用户行锁（SELECT ... FOR UPDATE），T02 的额度检查在其后进行。 */
    Long lockUser(@Param("userId") Long userId);

    /** 在持袋数（基线 4.2）：PENDING_USE、IN_USE、RETURNING 的订单数。 */
    int countHolding(@Param("userId") Long userId);

    boolean existsOrderByClientRequestIdAndBag(@Param("clientRequestId") String clientRequestId,
                                               @Param("bagId") Long bagId);
}
