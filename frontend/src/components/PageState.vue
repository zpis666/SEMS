<script setup>
import { WarningFilled } from '@element-plus/icons-vue'

// 三态展示（UI-08、视觉规范第 6 节）：失败 → 原因 + 重试；首屏加载 → 骨架屏；空数据 → 说明 + 可选操作。
// 重新加载（已有数据时的 loading）用 v-loading 遮罩，不清空内容。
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
    <el-empty
      v-else-if="empty"
      :description="emptyText"
    >
      <el-button
        v-if="emptyAction"
        type="primary"
        plain
        @click="emit('empty-action')"
      >
        {{ emptyAction }}
      </el-button>
    </el-empty>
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
  margin: 0;
  color: var(--sems-text-regular);
  word-break: break-all;
}

.sems-page-state__content {
  min-width: 0;
}
</style>
