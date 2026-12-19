<script setup>
import { computed } from 'vue'

// 空态线性小图（视觉规范第 10 节）：与页面同一套线条语言，替代 Element Plus 的立体插画。
// 纯 SVG 描边，尺寸由外层控制（1em × 1em），颜色用 currentColor（由外层给 --sems-text-placeholder）。
// 图形是固定的示意：bag 快递袋、order 订单单据、search 筛选无结果、box 通用空箱。
const props = defineProps({
  kind: {
    type: String,
    default: 'box',
    validator: (v) => ['bag', 'order', 'search', 'box'].includes(v),
  },
})

const titles = {
  bag: '快递袋',
  order: '订单',
  search: '筛选结果',
  box: '空',
}

const title = computed(() => titles[props.kind] ?? titles.box)
</script>

<template>
  <svg
    class="sems-empty-glyph"
    viewBox="0 0 72 72"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    role="img"
    :aria-label="`没有${title}`"
  >
    <!-- 快递袋：袋身 + 封口条 + 二维码 -->
    <template v-if="kind === 'bag'">
      <path d="M18 22h36l-2.5 34a3 3 0 0 1-3 2.8H23.5a3 3 0 0 1-3-2.8L18 22Z" />
      <path d="M18 22l4-9h28l4 9" />
      <path d="M18 22h36" />
      <rect
        x="28"
        y="34"
        width="16"
        height="14"
        rx="1.5"
      />
      <path d="M32 38h3v3h-3zM37 38h3v3h-3zM32 43h3v2h-3zM37 43h3v2h-3z" />
    </template>

    <!-- 订单：单据 + 文字线 + 印章 -->
    <template v-else-if="kind === 'order'">
      <path d="M22 12h22l8 8v38a2 2 0 0 1-2 2H22a2 2 0 0 1-2-2V14a2 2 0 0 1 2-2Z" />
      <path d="M44 12v8h8" />
      <path d="M27 30h18M27 37h18M27 44h10" />
      <circle
        cx="44"
        cy="49"
        r="5"
      />
      <path d="M42 49l1.6 1.6L46.5 47" />
    </template>

    <!-- 筛选无结果：放大镜 + 斜线 -->
    <template v-else-if="kind === 'search'">
      <circle
        cx="32"
        cy="32"
        r="15"
      />
      <path d="M43 43l13 13" />
      <path d="M26 32h12" />
    </template>

    <!-- 通用空箱：开盖的箱子 -->
    <template v-else>
      <path d="M14 28l22-10 22 10v22L36 60 14 50V28Z" />
      <path d="M14 28l22 10 22-10M36 38v22" />
      <path d="M25 22l22 10" />
    </template>
  </svg>
</template>

<style scoped>
/* 尺寸由外层控制（如 .sems-empty__glyph 的 72px），组件本身不设宽高，避免覆盖外层尺寸 */
.sems-empty-glyph {
  display: block;
  flex-shrink: 0;
}
</style>
