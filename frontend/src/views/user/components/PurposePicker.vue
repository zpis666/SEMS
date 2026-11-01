<script setup>
import { Goods, Promotion } from '@element-plus/icons-vue'

// 用途二选一（PG-06、基线 2.2）：取件用袋 PICKUP / 寄件用袋 SEND，大卡片各一句说明
const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue'])

const OPTIONS = [
  {
    value: 'PICKUP',
    title: '取件用袋',
    desc: '到驿站取包裹时使用，取走后可到任一站点投放并申报归还。',
    icon: Goods,
  },
  {
    value: 'SEND',
    title: '寄件用袋',
    desc: '用来包装要寄出的物品，袋随包裹寄出，由收件方投回任一站点。',
    icon: Promotion,
  },
]

function choose(value) {
  if (props.disabled) return
  emit('update:modelValue', value)
}
</script>

<template>
  <div
    class="sems-purpose"
    role="group"
    aria-label="选择用途"
  >
    <button
      v-for="option in OPTIONS"
      :key="option.value"
      type="button"
      class="sems-card sems-purpose__item"
      :class="{ 'is-active': modelValue === option.value }"
      :aria-pressed="modelValue === option.value ? 'true' : 'false'"
      :disabled="disabled"
      :data-testid="`purpose-${option.value}`"
      @click="choose(option.value)"
    >
      <el-icon
        :size="26"
        class="sems-purpose__icon"
      >
        <component :is="option.icon" />
      </el-icon>
      <span class="sems-purpose__title">{{ option.title }}</span>
      <span class="sems-purpose__desc">{{ option.desc }}</span>
    </button>
  </div>
</template>

<style scoped>
.sems-purpose {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
}

.sems-purpose__item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sems-space-1);
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: var(--sems-space-4);
  border: 2px solid transparent;
  border-radius: var(--sems-radius-lg);
  font: inherit;
  text-align: left;
  color: var(--sems-text-primary);
  cursor: pointer;
}

.sems-purpose__item:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-purpose__item.is-active {
  border-color: var(--sems-color-primary);
  background-color: var(--sems-color-primary-soft);
}

.sems-purpose__item:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.sems-purpose__icon {
  color: var(--sems-color-primary);
}

.sems-purpose__title {
  font-size: 16px;
  font-weight: 600;
}

.sems-purpose__desc {
  font-size: 13px;
  color: var(--sems-text-secondary);
}
</style>
