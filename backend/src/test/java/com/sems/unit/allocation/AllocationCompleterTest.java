package com.sems.unit.allocation;

import com.sems.module.allocation.entity.AllocationOrder;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import com.sems.module.allocation.rule.AllocationCompleter;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 收尾判定 tryComplete 的各分支（SDS 5.3.5）。 */
class AllocationCompleterTest {

    private final AllocationOrderMapper orderMapper = mock(AllocationOrderMapper.class);
    private final AllocationDetailMapper detailMapper = mock(AllocationDetailMapper.class);
    private final AllocationCompleter completer = new AllocationCompleter(orderMapper, detailMapper);

    private static AllocationOrder order(String status, boolean finished) {
        AllocationOrder o = new AllocationOrder();
        o.setId(1L);
        o.setStatus(status);
        o.setDispatchFinished(finished);
        return o;
    }

    @Test
    void notCompletedWhenDispatchNotFinished() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(order("IN_TRANSIT", false));

        assertThat(completer.tryComplete(1L)).isFalse();
        verify(orderMapper, never()).markCompleted(1L);
    }

    @Test
    void notCompletedWhenNotInTransit() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(order("CANCELLED", true));

        assertThat(completer.tryComplete(1L)).isFalse();
        verify(orderMapper, never()).markCompleted(1L);
    }

    @Test
    void notCompletedWhileShippedDetailRemains() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.countShippedForUpdate(1L)).thenReturn(1);

        assertThat(completer.tryComplete(1L)).isFalse();
        verify(orderMapper, never()).markCompleted(1L);
    }

    @Test
    void completedWhenNoShippedDetailRemains() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.countShippedForUpdate(1L)).thenReturn(0);
        when(orderMapper.markCompleted(1L)).thenReturn(1);

        assertThat(completer.tryComplete(1L)).isTrue();
    }

    @Test
    void notCompletedWhenConditionalUpdateMatchesNothing() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.countShippedForUpdate(1L)).thenReturn(0);
        when(orderMapper.markCompleted(1L)).thenReturn(0);

        assertThat(completer.tryComplete(1L)).isFalse();
    }

    @Test
    void notCompletedWhenOrderMissing() {
        when(orderMapper.selectByIdForUpdate(1L)).thenReturn(null);

        assertThat(completer.tryComplete(1L)).isFalse();
    }
}
