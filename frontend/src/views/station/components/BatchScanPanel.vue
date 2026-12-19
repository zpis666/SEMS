<script setup>
import { computed, ref } from 'vue'
import ScanInput from '@/components/ScanInput.vue'
import { BATCH_MAX_SIZE } from '@/constants/limits'

// 批量扫码面板（UI-07、F2-00 第 3 条）：ScanInput 清单 + 提交按钮。
// 清单为空时禁用提交（allowEmpty 为真时仍可提交，如调拨只点"出库完成"）；提交中 loading 防重复点击。
// 清单清空、失败项回填等由页面在提交结果后修改 v-model，本组件不做业务判断。
const props = defineProps({
  modelValue: {
    type: Array,
    default: () => [],
  },
  submitLabel: {
    type: String,
    default: '提交',
  },
  submitting: {
    type: Boolean,
    default: false,
  },
  // 允许清单为空时提交（调拨出库"只点出库完成"）
  allowEmpty: {
    type: Boolean,
    default: false,
  },
  // 页面级前置条件未满足时（如消毒未选方法、调拨未选单）整体禁用扫码与提交
  disabled: {
    type: Boolean,
    default: false,
  },
  submitDisabled: {
    type: Boolean,
    default: false,
  },
  placeholder: {
    type: String,
    default: '扫码或输入袋码后回车',
  },
  max: {
    type: Number,
    default: BATCH_MAX_SIZE,
  },
})

const emit = defineEmits(['update:modelValue', 'submit'])

const scanRef = ref(null)
const count = computed(() => props.modelValue?.length ?? 0)
const canSubmit = computed(
  () => !props.disabled && !props.submitDisabled && !props.submitting && (count.value > 0 || props.allowEmpty),
)
const label = computed(() => (count.value > 0 ? `${props.submitLabel} ${count.value} 只` : props.submitLabel))

function focus() {
  scanRef.value?.focus()
}

// 批量结果"仅保留失败项"等场景：整体替换清单，交给 ScanInput.setCodes（去重并截断到上限）
function setCodes(list) {
  scanRef.value?.setCodes(list)
}

defineExpose({ focus, setCodes })
</script>

<template>
  <div class="sems-batch-scan">
    <ScanInput
      ref="scanRef"
      :model-value="modelValue"
      :max="max"
      :placeholder="placeholder"
      :disabled="disabled || submitting"
      @update:model-value="emit('update:modelValue', $event)"
    >
      <template #row="slotProps">
        <slot
          name="row"
          v-bind="slotProps"
        />
      </template>
    </ScanInput>
    <div class="sems-batch-scan__submit">
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="!canSubmit"
        @click="emit('submit')"
      >
        {{ label }}
      </el-button>
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.sems-batch-scan {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-batch-scan__submit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--sems-space-2);
}

/* 手机档提交按钮通栏，触控目标 >= 44px（视觉规范第 4 节的用户端约定，站管端同样适用） */
@media (max-width: 767px) {
  .sems-batch-scan__submit :deep(.el-button) {
    width: 100%;
    min-height: 44px;
  }
}
</style>
