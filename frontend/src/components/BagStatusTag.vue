<script setup>
import { computed } from 'vue'
import { BAG_STATUS } from '@/constants/status'

// 袋状态标签（UI-04）：中文名与类型只从 constants/status.js 取；图标 + 文字，不只靠颜色
const props = defineProps({
  status: {
    type: String,
    default: '',
  },
})

// 未知编码显示原编码 + info 色（不吞掉后端新增的状态）
const info = computed(() => (Object.hasOwn(BAG_STATUS, props.status) ? BAG_STATUS[props.status] : null))
</script>

<template>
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
</template>

<style scoped>
.sems-status-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-1);
  border-radius: var(--sems-radius-sm);
}
</style>
