<script setup>
import { computed, ref } from 'vue'
import { CircleCheckFilled, CircleCloseFilled, InfoFilled, WarningFilled } from '@element-plus/icons-vue'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'

// 操作结果卡（视觉规范第 6 节）：大图标 + 标题 + 说明 + 操作按钮（插槽 actions）。
// 入场只有一种：图标略放大淡入，标题、说明与操作按阅读顺序跟上（每块 70ms），不弹跳。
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
const root = ref(null)

useGsap(root, ({ q: find }) => {
  // 结论先到：图标淡入，其余按阅读顺序跟上（每块 70ms）。
  // 只淡透明度（不用 autoAlpha/visibility）：结果卡里的订单号等文字要能随时被读取（e2e 回读）。
  const tl = gsap.timeline()
  tl.from(find('.sems-result-card__icon'), { scale: 0.7, opacity: 0, duration: 0.5 })
    .from(find('.sems-result-card__title'), { y: 10, opacity: 0, duration: 0.55 }, '<0.12')
    .from(find('.sems-result-card__desc, .sems-result-card__body'), { y: 10, opacity: 0, duration: 0.55, stagger: 0.07 }, '<0.07')
    .from(find('.sems-result-card__actions'), { y: 10, opacity: 0, duration: 0.55 }, '<0.07')
})
</script>

<template>
  <div
    ref="root"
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
  padding: var(--sems-space-7) var(--sems-space-5);
  text-align: center;
}

.sems-result-card__icon {
  font-size: 56px;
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
  font-size: var(--sems-text-2xl);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
}

.sems-result-card__body {
  width: 100%;
  max-width: 480px;
}

.sems-result-card__desc {
  margin: 0;
  max-width: 480px;
  font-size: var(--sems-text-base);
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
