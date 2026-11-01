<script setup>
import { computed } from 'vue'
import { ORDER_STATUS, OVERDUE_TAG } from '@/constants/status'

// 订单状态标签（UI-04）：状态名与颜色只取 constants/status.js；逾期是标记，不是状态（基线 4.2）
const props = defineProps({
  status: {
    type: String,
    default: '',
  },
  overdue: {
    type: Boolean,
    default: false,
  },
})

const info = computed(() => (Object.hasOwn(ORDER_STATUS, props.status) ? ORDER_STATUS[props.status] : null))
</script>

<template>
  <span class="sems-order-status">
    <el-tag
      disable-transitions
      effect="light"
      size="small"
      :type="info ? info.type : 'info'"
      :data-status="status"
      class="sems-status-tag"
    >
      <el-icon v-if="info">
        <component :is="info.icon" />
      </el-icon>
      <span>{{ info ? info.label : status || '—' }}</span>
    </el-tag>
    <el-tag
      v-if="overdue"
      disable-transitions
      effect="light"
      size="small"
      :type="OVERDUE_TAG.type"
      data-overdue="true"
      class="sems-status-tag"
    >
      <el-icon>
        <component :is="OVERDUE_TAG.icon" />
      </el-icon>
      <span>{{ OVERDUE_TAG.label }}</span>
    </el-tag>
  </span>
</template>

<style scoped>
.sems-order-status {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-1);
}

.sems-status-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-1);
  border-radius: var(--sems-radius-sm);
}
</style>
