<script setup>
import { CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

// 初始密码一次性展示（PG-19、SDS 10.6.3、SDS 9.2）：等宽大字 + 复制按钮，关闭即由父组件清空内存中的口令。
// 口令只通过 props 传入，不写入日志、存储或 URL。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  title: {
    type: String,
    default: '初始密码',
  },
  phone: {
    type: String,
    default: '',
  },
  password: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue', 'close'])

function close() {
  emit('close')
  emit('update:modelValue', false)
}

async function copy() {
  try {
    await navigator.clipboard.writeText(props.password)
    ElMessage.success('已复制初始密码')
  } catch {
    // 非安全上下文下剪贴板不可用，只能手动选择文字
    ElMessage.error('复制失败，请手动选择密码')
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="title"
    width="460px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    destroy-on-close
    @update:model-value="(value) => { if (!value) close() }"
  >
    <div
      v-if="password"
      class="sems-otp"
    >
      <p class="sems-otp__intro">
        账号 <span class="sems-code">{{ phone }}</span> 的初始密码如下，请立即告知用户。
      </p>
      <div class="sems-otp__box">
        <span
          class="sems-otp__password"
          data-testid="one-time-password"
        >{{ password }}</span>
        <el-button
          :icon="CopyDocument"
          @click="copy"
        >
          复制
        </el-button>
      </div>
      <el-alert
        type="warning"
        show-icon
        :closable="false"
        title="关闭后无法再次查看。该账号首次登录须修改此密码。"
      />
    </div>
    <template #footer>
      <el-button
        type="primary"
        @click="close"
      >
        我已记录，关闭
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-otp {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
}

.sems-otp__intro {
  margin: 0;
  color: var(--sems-text-regular);
}

.sems-otp__box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  padding: var(--sems-space-4);
  border: 1px dashed var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-otp__password {
  font-family: var(--sems-font-mono);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--sems-text-primary);
  word-break: break-all;
  user-select: all;
}
</style>
