<script setup>
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createStation, updateStation } from '@/api/station'

// 新建 / 编辑站点（PG-20，FR-M3-01）。字段与 StationSaveReq 逐字一致；长度与后端 @Size 对齐。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  // 为空即新建
  station: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'saved'])

const formRef = ref(null)
const submitting = ref(false)
const form = reactive({ stationCode: '', name: '', address: '', openHours: '', warnThreshold: null })

const rules = {
  stationCode: [
    { required: true, message: '请输入站点编码', trigger: 'blur' },
    { max: 20, message: '站点编码不超过 20 个字符', trigger: 'blur' },
  ],
  name: [
    { required: true, message: '请输入站点名称', trigger: 'blur' },
    { max: 50, message: '站点名称不超过 50 个字符', trigger: 'blur' },
  ],
  address: [
    { required: true, message: '请输入地址', trigger: 'blur' },
    { max: 200, message: '地址不超过 200 个字符', trigger: 'blur' },
  ],
  openHours: [{ max: 50, message: '营业时间不超过 50 个字符', trigger: 'blur' }],
  warnThreshold: [
    { required: true, message: '请输入预警阈值', trigger: 'change' },
    { type: 'number', min: 0, message: '预警阈值不能小于 0', trigger: 'change' },
  ],
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.stationCode = props.station?.stationCode ?? ''
    form.name = props.station?.name ?? ''
    form.address = props.station?.address ?? ''
    form.openHours = props.station?.openHours ?? ''
    form.warnThreshold = props.station?.warnThreshold ?? null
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

  const payload = {
    stationCode: form.stationCode.trim(),
    name: form.name.trim(),
    address: form.address.trim(),
    openHours: form.openHours.trim() || null,
    warnThreshold: form.warnThreshold,
  }
  submitting.value = true
  try {
    if (props.station) {
      await updateStation(props.station.id, payload)
      ElMessage.success('站点已保存')
    } else {
      await createStation(payload)
      ElMessage.success('站点已新建')
    }
    emit('saved')
    close()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="station ? '编辑站点' : '新建站点'"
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
        label="站点编码"
        prop="stationCode"
      >
        <el-input
          v-model="form.stationCode"
          maxlength="20"
          placeholder="如 ST-001"
        />
      </el-form-item>
      <el-form-item
        label="站点名称"
        prop="name"
      >
        <el-input
          v-model="form.name"
          maxlength="50"
          placeholder="站点名称"
        />
      </el-form-item>
      <el-form-item
        label="地址"
        prop="address"
      >
        <el-input
          v-model="form.address"
          maxlength="200"
          placeholder="站点所在地址"
        />
      </el-form-item>
      <el-form-item
        label="营业时间"
        prop="openHours"
      >
        <el-input
          v-model="form.openHours"
          maxlength="50"
          placeholder="选填，如 08:00-22:00"
        />
      </el-form-item>
      <el-form-item
        label="预警阈值（可用袋数）"
        prop="warnThreshold"
      >
        <el-input-number
          v-model="form.warnThreshold"
          :min="0"
          :precision="0"
          controls-position="right"
          class="sems-form-full"
        />
      </el-form-item>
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
        保存
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-form-full {
  width: 100%;
}
</style>
