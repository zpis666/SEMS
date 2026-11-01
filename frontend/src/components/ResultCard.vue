<script setup>
import { computed } from 'vue'
import { CircleCheckFilled, CircleCloseFilled, InfoFilled, WarningFilled } from '@element-plus/icons-vue'

// 操作结果卡（视觉规范第 6 节）：大图标 + 标题 + 说明 + 操作按钮（插槽 actions）
const props = defineProps({
  type: {
    type: String,
    default: 'success',
    validator: (v) => ['success', 'error', 'warning', 'info'].includes(v),
  },
  title: {
    type: String,
    default: '',
  },
  description: {
    type: String,
    default: '',
  },
})

const ICONS = {
  success: CircleCheckFilled,
  error: CircleCloseFilled,
  warning: WarningFilled,
  info: InfoFilled,
}

const icon = computed(() => ICONS[props.type] ?? InfoFilled)
</script>

<template>
  <div
    class="sems-card sems-result-card"
    :class="`is-${type}`"
    role="status"
  >
    <el-icon class="sems-result-card__icon">
      <component :is="icon" />
    </el-icon>
    <h2 class="sems-result-card__title">
      {{ title }}
    </h2>
    <p
      v-if="description"
      class="sems-result-card__desc"
    >
      {{ description }}
    </p>
    <div
      v-if="$slots.default"
      class="sems-result-card__body"
    >
      <slot />
    </div>
    <div
      v-if="$slots.actions"
      class="sems-result-card__actions"
    >
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.sems-result-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sems-space-3);
  padding: var(--sems-space-6) var(--sems-space-4);
  text-align: center;
}

.sems-result-card__icon {
  font-size: 64px;
}

.sems-result-card.is-success .sems-result-card__icon {
  color: var(--sems-color-success);
}

.sems-result-card.is-error .sems-result-card__icon {
  color: var(--sems-color-danger);
}

.sems-result-card.is-warning .sems-result-card__icon {
  color: var(--sems-color-warning);
}

.sems-result-card.is-info .sems-result-card__icon {
  color: var(--sems-color-info);
}

.sems-result-card__title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-result-card__body {
  width: 100%;
  max-width: 480px;
}

.sems-result-card__desc {
  margin: 0;
  max-width: 480px;
  font-size: 14px;
  color: var(--sems-text-regular);
  word-break: break-all;
}

.sems-result-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--sems-space-2);
  margin-top: var(--sems-space-2);
}
</style>
