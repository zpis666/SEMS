<script setup>
import { reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import CodeText from '@/components/CodeText.vue'
import { confirmOrderLost } from '@/api/order'

// 确认遗失（PG-22、UC-P-04、T16）：原因必填（责任说明）；提交前再做一次危险确认。
// 时限 C-04 由父组件按取袋时间前端判断（按钮禁用）；后端仍做最终校验（4010）。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  orderNo: {
    type: String,
    default: '',
  },
  bagCode: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue', 'done'])

const formRef = ref(null)
const submitting = ref(false)
const form = reactive({ reason: '' })

const rules = {
  reason: [
    { required: true, whitespace: true, message: '请填写遗失原因（责任说明）', trigger: 'blur' },
    { max: 200, message: '原因不超过 200 个字符', trigger: 'blur' },
  ],
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.reason = ''
    submitting.value = false
    formRef.value?.clearValidate()
  },
)

function close() {
  emit('update:modelValue', false)
}

async function submit() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid || submitting.value) return

  try {
    await ElMessageBox.confirm(
      `确认订单 ${props.orderNo} 遗失？袋与订单将转为"丢失"，不再计入可用库存。此操作不可撤销。`,
      '确认遗失',
      { type: 'warning', confirmButtonText: '确认遗失', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    )
  } catch {
    return
  }

  submitting.value = true
  try {
    await confirmOrderLost(props.orderNo, { reason: form.reason.trim() })
    ElMessage.success('已确认遗失')
    emit('done')
    close()
  } catch {
    // 4010 等错误已由请求层提示（后端中文文案）
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="确认遗失"
    width="480px"
    :close-on-click-modal="false"
    destroy-on-close
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <div class="sems-lost">
      <el-alert
        type="error"
        show-icon
        :closable="false"
        title="确认后订单与袋转为丢失，袋不再计入任何站点的可用库存，且不可撤销。"
      />
      <p class="sems-lost__meta">
        订单 <CodeText :value="orderNo" /> · 袋码 <CodeText :value="bagCode" />
      </p>
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
      >
        <el-form-item
          label="遗失原因（必填，将记入责任说明）"
          prop="reason"
        >
          <el-input
            v-model="form.reason"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="例如：用户超期未归还且多次联系无果"
          />
        </el-form-item>
      </el-form>
    </div>
    <template #footer>
      <el-button @click="close">
        取消
      </el-button>
      <el-button
        type="danger"
        plain
        :loading="submitting"
        @click="submit"
      >
        确认遗失
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-lost {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
}

.sems-lost__meta {
  margin: 0;
  color: var(--sems-text-regular);
  word-break: break-all;
}
</style>
