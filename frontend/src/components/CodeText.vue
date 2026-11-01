<script setup>
import { CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

// 编码展示（视觉规范第 2 节）：袋码、订单号、运单号、批次号统一等宽；过长省略，悬浮看全文
const props = defineProps({
  value: {
    type: String,
    default: '',
  },
  copyable: {
    type: Boolean,
    default: false,
  },
  ellipsis: {
    type: Boolean,
    default: true,
  },
})

async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    ElMessage.success('已复制')
  } catch {
    // 非安全上下文（非 HTTPS 且非 localhost）下剪贴板 API 不可用
    ElMessage.error('复制失败，请手动选择文字')
  }
}
</script>

<template>
  <span class="sems-code-text">
    <button
      v-if="copyable && value"
      type="button"
      class="sems-code-text__copy"
      :title="`点击复制：${value}`"
      @click="copy"
    >
      <span
        class="sems-code"
        :class="{ 'is-ellipsis': ellipsis }"
      >{{ value }}</span>
      <el-icon class="sems-code-text__icon">
        <CopyDocument />
      </el-icon>
    </button>
    <span
      v-else
      class="sems-code"
      :class="{ 'is-ellipsis': ellipsis }"
      :title="value"
    >{{ value || '—' }}</span>
  </span>
</template>

<style scoped>
.sems-code-text {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  vertical-align: middle;
}

.sems-code.is-ellipsis {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.sems-code-text__copy {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-1);
  max-width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.sems-code-text__copy:hover {
  color: var(--sems-color-primary);
}

.sems-code-text__copy:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
  border-radius: var(--sems-radius-sm);
}

.sems-code-text__icon {
  flex-shrink: 0;
  color: var(--sems-text-secondary);
}
</style>
