<script setup>
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import StationSelect from '@/components/StationSelect.vue'
import { createAllocation } from '@/api/allocation'

// 新建调拨单（PG-23、UC-P-03、FR-M3-09）：源站、目标站（不可相同）、计划数量。
// 创建后为 CREATED，不锁定具体袋；出库由源站站管逐袋扫码（T14）。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'created'])

const formRef = ref(null)
const submitting = ref(false)
const form = reactive({ fromStationId: null, toStationId: null, plannedCount: null, remark: '' })

const rules = {
  fromStationId: [{ required: true, message: '请选择源站', trigger: 'change' }],
  toStationId: [
    { required: true, message: '请选择目标站', trigger: 'change' },
    {
      validator: (rule, value, callback) => {
        if (value && value === form.fromStationId) callback(new Error('源站与目标站不能相同'))
        else callback()
      },
      trigger: 'change',
    },
  ],
  plannedCount: [
    { required: true, message: '请输入计划数量', trigger: 'change' },
    { type: 'number', min: 1, message: '计划数量至少为 1', trigger: 'change' },
  ],
  remark: [{ max: 200, message: '备注不超过 200 个字符', trigger: 'blur' }],
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.fromStationId = null
    form.toStationId = null
    form.plannedCount = null
    form.remark = ''
    submitting.value = false
    formRef.value?.clearValidate()
  },
)

watch(
  () => form.fromStationId,
  () => {
    if (form.toStationId) formRef.value?.validateField('toStationId').catch(() => {})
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

  submitting.value = true
  try {
    await createAllocation({
      fromStationId: form.fromStationId,
      toStationId: form.toStationId,
      plannedCount: form.plannedCount,
      remark: form.remark.trim() || null,
    })
    ElMessage.success('调拨单已创建')
    emit('created')
    close()
  } catch {
    // 错误（如 4009 站点已停用）已由请求层提示
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="新建调拨单"
    width="520px"
    :close-on-click-modal="false"
    destroy-on-close
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
    >
      <el-form-item
        label="源站（补出袋的站点）"
        prop="fromStationId"
      >
        <StationSelect
          v-model="form.fromStationId"
          show-stock
          class="sems-form-full"
        />
      </el-form-item>
      <el-form-item
        label="目标站（补入袋的站点）"
        prop="toStationId"
      >
        <StationSelect
          v-model="form.toStationId"
          show-stock
          class="sems-form-full"
        />
      </el-form-item>
      <el-form-item
        label="计划数量"
        prop="plannedCount"
      >
        <el-input-number
          v-model="form.plannedCount"
          :min="1"
          :precision="0"
          controls-position="right"
          class="sems-form-full"
        />
      </el-form-item>
      <el-form-item
        label="备注"
        prop="remark"
      >
        <el-input
          v-model="form.remark"
          type="textarea"
          :rows="2"
          maxlength="200"
          show-word-limit
          placeholder="选填"
        />
      </el-form-item>
      <p class="sems-form-hint">
        创建后为"已创建"，此时不锁定具体袋；源站出库时再逐袋扫码。
      </p>
    </el-form>
    <template #footer>
      <el-button @click="close">
        取消
      </el-button>
      <el-button
        type="primary"
        :loading="submitting"
        @click="submit"
      >
        创建调拨单
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-form-full {
  width: 100%;
}

.sems-form-hint {
  margin: 0;
  font-size: 12px;
  color: var(--sems-text-secondary);
}
</style>
