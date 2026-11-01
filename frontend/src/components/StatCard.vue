<script setup>
import { computed } from 'vue'

// KPI 卡（视觉规范第 3 节）：左侧主色浅底圆形图标，右侧标签 + 大数字 + 可选副文字
const props = defineProps({
  label: {
    type: String,
    default: '',
  },
  value: {
    type: [String, Number],
    default: null,
  },
  icon: {
    type: Object,
    default: null,
  },
  hint: {
    type: String,
    default: '',
  },
  // 副文字颜色：danger 用于"低于预警"等需要注意的场景
  hintType: {
    type: String,
    default: 'info',
    validator: (v) => ['primary', 'success', 'warning', 'danger', 'info'].includes(v),
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const displayValue = computed(() => (props.value === null || props.value === undefined || props.value === '' ? '—' : props.value))
</script>

<template>
  <div class="sems-card sems-stat-card">
    <div class="sems-stat-card__icon">
      <el-icon
        v-if="icon"
        :size="22"
      >
        <component :is="icon" />
      </el-icon>
    </div>
    <div class="sems-stat-card__body">
      <div class="sems-stat-card__label">
        {{ label }}
      </div>
      <el-skeleton-item
        v-if="loading"
        variant="h3"
        class="sems-stat-card__skeleton"
      />
      <div
        v-else
        class="sems-stat-card__value sems-num"
      >
        {{ displayValue }}
      </div>
      <div
        v-if="hint && !loading"
        class="sems-stat-card__hint"
        :class="`is-${hintType}`"
      >
        {{ hint }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.sems-stat-card {
  display: flex;
  align-items: center;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-stat-card__icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-color-primary);
}

.sems-stat-card__body {
  min-width: 0;
}

.sems-stat-card__label {
  font-size: 13px;
  color: var(--sems-text-secondary);
}

.sems-stat-card__value {
  font-size: 28px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--sems-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-stat-card__skeleton {
  width: 60%;
  margin-top: var(--sems-space-1);
}

/* 手机档两列半宽卡：缩小数字，避免"13.0%"被省略 */
@media (max-width: 767px) {
  .sems-stat-card__value {
    font-size: 22px;
  }
}

.sems-stat-card__hint {
  font-size: 12px;
  color: var(--sems-text-secondary);
}

.sems-stat-card__hint.is-primary {
  color: var(--sems-color-primary);
}

.sems-stat-card__hint.is-success {
  color: var(--sems-color-success);
}

.sems-stat-card__hint.is-warning {
  color: var(--sems-color-warning);
}

.sems-stat-card__hint.is-danger {
  color: var(--sems-color-danger);
}
</style>
