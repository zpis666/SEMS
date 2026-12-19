<script setup>
import { WarningFilled } from '@element-plus/icons-vue'
import EmptyGlyph from '@/components/EmptyGlyph.vue'

// 三态展示（UI-08、视觉规范第 6、10 节）：失败 → 原因 + 重试；首屏加载 → 骨架屏；空数据 → 说明 + 可选操作。
// 重新加载（已有数据时的 loading）用 v-loading 遮罩，不清空内容。
// 空态图与文案用本组件自带的线性小图（EmptyGlyph），不再使用 Element Plus 的立体插画。
defineProps({
  loading: {
    type: Boolean,
    default: false,
  },
  // 失败原因（已是中文文案，由 errorText 映射）；为空表示没有错误
  error: {
    type: String,
    default: '',
  },
  empty: {
    type: Boolean,
    default: false,
  },
  emptyText: {
    type: String,
    default: '暂无数据',
  },
  // 空数据时的操作按钮文字（如"去扫码取袋"）；为空则不显示按钮
  emptyAction: {
    type: String,
    default: '',
  },
  // 空态图的种类：bag 袋 / order 订单 / search 筛选结果 / box 通用
  emptyGlyph: {
    type: String,
    default: 'box',
    validator: (v) => ['bag', 'order', 'search', 'box'].includes(v),
  },
})

const emit = defineEmits(['retry', 'empty-action'])
</script>

<template>
  <div class="sems-page-state">
    <div
      v-if="error"
      class="sems-page-state__error"
      role="alert"
    >
      <el-icon class="sems-page-state__error-icon">
        <WarningFilled />
      </el-icon>
      <p class="sems-page-state__error-text">
        {{ error }}
      </p>
      <el-button
        type="primary"
        plain
        @click="emit('retry')"
      >
        重试
      </el-button>
    </div>
    <el-skeleton
      v-else-if="loading && empty"
      :rows="3"
      animated
    />
    <div
      v-else-if="empty"
      class="sems-empty"
    >
      <EmptyGlyph
        class="sems-empty__glyph"
        :kind="emptyGlyph"
      />
      <p class="sems-empty__title">
        {{ emptyText }}
      </p>
      <el-button
        v-if="emptyAction"
        type="primary"
        plain
        class="sems-empty__action"
        @click="emit('empty-action')"
      >
        {{ emptyAction }}
      </el-button>
    </div>
    <div
      v-else
      v-loading="loading"
      class="sems-page-state__content"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.sems-page-state {
  min-width: 0;
}

.sems-page-state__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sems-space-3);
  padding: var(--sems-space-6) var(--sems-space-4);
  text-align: center;
}

.sems-page-state__error-icon {
  font-size: 40px;
  color: var(--sems-color-danger);
}

.sems-page-state__error-text {
  max-width: 420px;
  margin: 0;
  color: var(--sems-text-regular);
  word-break: break-all;
}

.sems-page-state__content {
  min-width: 0;
}
</style>
