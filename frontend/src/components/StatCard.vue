<script setup>
import { computed, ref, watch } from 'vue'
import { canTweenNumbers } from '@/utils/numberTween'
import { useGsap } from '@/utils/useGsap'
import { tweenDisplayNumber } from '@/utils/motion'

// KPI 卡（视觉规范第 3、10 节）：标签 + 大数字 + 可选副文字。
// 数字只在"两个真实值之间"补间（刷新、实时推送时能看到哪一项变了）；
// 首屏（骨架 → 数值）直接给结果：滚动会推迟关键信息，也让读屏与自动化读到中间态。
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
  // 数字上方的强调色（用于"需要注意"的那一项）
  tone: {
    type: String,
    default: '',
    validator: (v) => ['', 'primary', 'success', 'warning', 'danger'].includes(v),
  },
})

const displayValue = computed(() =>
  props.value === null || props.value === undefined || props.value === '' ? '—' : String(props.value),
)

// 补间期间显示的文本；平时与 displayValue 相同
const shown = ref(displayValue.value)
const root = ref(null)
let last = null
let current = null

// 动效关闭时（减弱动态效果、单元测试）run() 是空操作，watch 里另有直接落值的分支
const { run } = useGsap(root)

watch(
  displayValue,
  (next) => {
    const previous = last
    last = next
    // 两个值是同形状的数字才补间；"—"、首屏骨架到数值、以及未启用动效时直接给结果
    if (previous === null || !canTweenNumbers(previous, next)) {
      current?.kill()
      shown.value = next
      return
    }
    const tween = run(() => {
      current?.kill()
      current = tweenDisplayNumber({
        from: previous,
        to: next,
        duration: 0.8,
        onUpdate: (text) => {
          shown.value = text
        },
        onComplete: () => {
          shown.value = next
        },
      })
      return current
    })
    // run() 在动效未启用时是空操作：此时直接落到终值
    if (!tween) shown.value = next
  },
  { immediate: true },
)
</script>

<template>
  <div
    ref="root"
    class="sems-card sems-stat-card"
    :class="tone ? `is-${tone}` : ''"
  >
    <div class="sems-stat-card__head">
      <span class="sems-stat-card__label">{{ label }}</span>
      <el-icon
        v-if="icon"
        :size="16"
        class="sems-stat-card__icon"
      >
        <component :is="icon" />
      </el-icon>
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
      {{ shown }}
    </div>
    <div
      v-if="hint && !loading"
      class="sems-stat-card__hint"
      :class="`is-${hintType}`"
    >
      {{ hint }}
    </div>
  </div>
</template>

<style scoped>
.sems-stat-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-1);
  padding: var(--sems-space-4);
  min-width: 0;
}

.sems-stat-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-stat-card__label {
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-stat-card__icon {
  flex-shrink: 0;
  color: var(--sems-text-placeholder);
}

.sems-stat-card__value {
  font-size: var(--sems-text-4xl);
  font-weight: 600;
  line-height: var(--sems-leading-tight);
  letter-spacing: -0.02em;
  color: var(--sems-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-stat-card__skeleton {
  width: 60%;
  height: 40px;
  margin-top: var(--sems-space-1);
}

.sems-stat-card__hint {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  font-weight: 600;
}

/* 强调色只染数字，不铺色块 */
.sems-stat-card.is-primary .sems-stat-card__value {
  color: var(--sems-color-primary);
}

.sems-stat-card.is-success .sems-stat-card__value {
  color: var(--sems-color-success);
}

.sems-stat-card.is-warning .sems-stat-card__value {
  color: var(--sems-color-warning);
}

.sems-stat-card.is-danger .sems-stat-card__value {
  color: var(--sems-color-danger);
}

.sems-stat-card.is-danger .sems-stat-card__icon {
  color: var(--sems-color-danger);
}

/* 手机档两列半宽卡：缩小数字，避免"13.0%"被省略 */
@media (max-width: 767px) {
  .sems-stat-card {
    padding: var(--sems-space-3);
  }

  .sems-stat-card__value {
    font-size: var(--sems-text-3xl);
  }
}
</style>
