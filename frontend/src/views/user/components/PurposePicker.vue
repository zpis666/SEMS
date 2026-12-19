<script setup>
import { Goods, Promotion } from '@element-plus/icons-vue'

// 用途二选一（PG-06、基线 2.2）：取件用袋 PICKUP / 寄件用袋 SEND，卡片各一句说明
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
      class="sems-purpose__item"
      :class="{ 'is-active': modelValue === option.value }"
      :aria-pressed="modelValue === option.value ? 'true' : 'false'"
      :disabled="disabled"
      :data-testid="`purpose-${option.value}`"
      @click="choose(option.value)"
    >
      <span class="sems-purpose__icon">
        <el-icon :size="22">
          <component :is="option.icon" />
        </el-icon>
      </span>
      <span class="sems-purpose__text">
        <span class="sems-purpose__title">{{ option.title }}</span>
        <span class="sems-purpose__desc">{{ option.desc }}</span>
      </span>
      <span
        class="sems-purpose__radio"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<style scoped>
.sems-purpose {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-purpose__item {
  display: flex;
  align-items: flex-start;
  gap: var(--sems-space-3);
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: var(--sems-space-4);
  border: 0;
  border-radius: var(--sems-radius-lg);
  background-color: var(--sems-bg-card);
  box-shadow: var(--sems-shadow-card);
  font: inherit;
  text-align: left;
  color: var(--sems-text-primary);
  cursor: pointer;
  transition:
    background-color var(--sems-dur-base) var(--sems-ease-control),
    box-shadow var(--sems-dur-base) var(--sems-ease-control),
    color var(--sems-dur-base) var(--sems-ease-control);
}

.sems-purpose__item:hover:not(:disabled) {
  box-shadow: var(--sems-shadow-card-hover);
}

.sems-purpose__item:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-purpose__item.is-active {
  background-color: var(--sems-color-primary-soft);
  box-shadow: 0 0 0 1.5px var(--sems-color-primary);
}

.sems-purpose__item:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.sems-purpose__icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-color-primary);
}

.sems-purpose__item.is-active .sems-purpose__icon {
  background-color: var(--sems-bg-card);
}

.sems-purpose__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sems-purpose__title {
  font-size: var(--sems-text-md);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
}

.sems-purpose__item.is-active .sems-purpose__title {
  color: var(--sems-color-primary-dark);
}

.sems-purpose__desc {
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-purpose__radio {
  position: relative;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin-top: 2px;
  box-sizing: border-box;
  border: 1.5px solid var(--sems-border-strong);
  border-radius: 50%;
  transition:
    border-color var(--sems-dur-base) var(--sems-ease-control),
    background-color var(--sems-dur-base) var(--sems-ease-control);
}

.sems-purpose__item.is-active .sems-purpose__radio {
  border-color: var(--sems-color-primary);
  background-color: var(--sems-color-primary);
}

.sems-purpose__item.is-active .sems-purpose__radio::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--sems-bg-card);
  transform: translate(-50%, -50%);
}
</style>
