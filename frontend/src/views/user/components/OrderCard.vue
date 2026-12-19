<script setup>
import { ArrowRight, Clock, EditPen, Location } from '@element-plus/icons-vue'
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import { ORDER_TYPE, enumLabel } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'

// 订单卡（PG-05 进行中订单、PG-07 订单列表）：整卡可点，进入订单详情（PG-08）
defineProps({
  order: {
    type: Object,
    required: true,
  },
  stationLabel: {
    type: String,
    default: '',
  },
})
</script>

<template>
  <router-link
    :to="`/m/orders/${order.orderNo}`"
    class="sems-card sems-card--link sems-order-card"
  >
    <div class="sems-order-card__head">
      <CodeText
        :value="order.orderNo"
        class="sems-order-card__code"
      />
      <OrderStatusTag
        :status="order.status"
        :overdue="order.overdueFlag === true"
      />
    </div>

    <div class="sems-order-card__facts">
      <span class="sems-order-card__fact">
        <span class="sems-order-card__fact-label">用途</span>
        <span>{{ enumLabel(ORDER_TYPE, order.orderType) }}</span>
      </span>
      <span class="sems-order-card__fact">
        <span class="sems-order-card__fact-label">袋码</span>
        <CodeText :value="order.bagCode" />
      </span>
    </div>

    <div class="sems-order-card__facts sems-order-card__facts--muted">
      <span class="sems-order-card__fact">
        <el-icon :size="13"><Location /></el-icon>
        <span>{{ stationLabel || '取袋站点未知' }}</span>
      </span>
      <span class="sems-order-card__fact">
        <el-icon :size="13"><Clock /></el-icon>
        <span class="sems-num">{{ formatDateTime(order.borrowedAt) }}</span>
      </span>
    </div>

    <p
      v-if="order.status === 'PENDING_USE'"
      class="sems-order-card__todo"
    >
      <el-icon :size="14"><EditPen /></el-icon>
      <span>请先完成启用登记</span>
      <el-icon
        class="sems-order-card__todo-arrow"
        :size="14"
      >
        <ArrowRight />
      </el-icon>
    </p>
  </router-link>
</template>

<style scoped>
.sems-order-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  color: var(--sems-text-primary);
  text-decoration: none;
}

.sems-order-card:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-order-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-order-card__code {
  min-width: 0;
}

.sems-order-card__code :deep(.sems-code) {
  font-size: var(--sems-text-md);
  font-weight: 600;
  letter-spacing: 0.01em;
}

.sems-order-card__facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px var(--sems-space-3);
  min-width: 0;
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-regular);
}

.sems-order-card__facts--muted {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-order-card__fact {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.sems-order-card__fact-label {
  flex-shrink: 0;
  color: var(--sems-text-secondary);
}

.sems-order-card__todo {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 7px 10px;
  border-radius: var(--sems-radius-sm);
  background-color: var(--sems-color-warning-soft);
  font-size: var(--sems-text-sm);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-color-warning);
}

.sems-order-card__todo-arrow {
  margin-left: auto;
  flex-shrink: 0;
}
</style>
