<script setup>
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
    class="sems-card sems-order-card"
  >
    <div class="sems-order-card__head">
      <CodeText :value="order.orderNo" />
      <OrderStatusTag
        :status="order.status"
        :overdue="order.overdueFlag === true"
      />
    </div>
    <div class="sems-order-card__meta">
      <span>{{ enumLabel(ORDER_TYPE, order.orderType) }}</span>
      <span class="sems-order-card__sep">·</span>
      <CodeText :value="order.bagCode" />
    </div>
    <div class="sems-order-card__meta sems-muted">
      <span>{{ stationLabel || '取袋站点未知' }}</span>
      <span class="sems-order-card__sep">·</span>
      <span>取袋 {{ formatDateTime(order.borrowedAt) }}</span>
    </div>
    <p
      v-if="order.status === 'PENDING_USE'"
      class="sems-order-card__todo"
    >
      请先完成启用登记 ›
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

.sems-order-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-1);
  min-width: 0;
  font-size: 13px;
  color: var(--sems-text-regular);
}

.sems-order-card__sep {
  color: var(--sems-text-placeholder);
}

.sems-order-card__todo {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--sems-color-warning);
}
</style>
