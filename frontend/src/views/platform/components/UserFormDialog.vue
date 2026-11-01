<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import StationSelect from '@/components/StationSelect.vue'
import { createUser, updateUser } from '@/api/user'
import { ROLE, enumLabel, enumOptions } from '@/constants/enums'
import { PHONE_PATTERN } from '@/constants/limits'

// 新建 / 编辑账号（PG-19、UC-P-01）。平台只能建站管与平台管理员；站管必须绑定启用站点。
// target 为空即新建；编辑时角色或站点变化会使该账号当前登录失效（后端 token_version+1）。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  target: {
    type: Object,
    default: null,
  },
  // 编辑的是当前登录账号：不能改自己的角色（后端 PARAM_INVALID）
  self: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'created', 'saved'])

const ADMIN_ROLE_OPTIONS = enumOptions(ROLE).filter((opt) => opt.value !== 'USER')
const formRef = ref(null)
const submitting = ref(false)
const form = reactive({ phone: '', nickname: '', role: 'STATION_ADMIN', stationId: null })

const isEdit = computed(() => props.target !== null)
// 普通用户与当前账号自身的角色不可改，只能改昵称
const roleLocked = computed(() => isEdit.value && (props.self || props.target?.role === 'USER'))
const showStation = computed(() => form.role === 'STATION_ADMIN')

const scopeChanged = computed(() => {
  if (!isEdit.value) return false
  const nextStation = showStation.value ? form.stationId : null
  return form.role !== props.target.role || (nextStation ?? null) !== (props.target.stationId ?? null)
})

const rules = {
  phone: [
    { required: true, message: '请输入 11 位手机号', trigger: 'blur' },
    { pattern: PHONE_PATTERN, message: '手机号格式不正确', trigger: 'blur' },
  ],
  nickname: [
    { required: true, message: '请输入昵称', trigger: 'blur' },
    { max: 20, message: '昵称不超过 20 个字符', trigger: 'blur' },
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
  stationId: [
    {
      validator: (rule, value, callback) => {
        if (showStation.value && !value) callback(new Error('站点管理员必须绑定站点'))
        else callback()
      },
      trigger: 'change',
    },
  ],
}

// 每次打开重新填充，避免上一次的输入残留
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.phone = props.target?.phone ?? ''
    form.nickname = props.target?.nickname ?? ''
    form.role = props.target?.role ?? 'STATION_ADMIN'
    form.stationId = props.target?.stationId ?? null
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

  submitting.value = true
  const stationId = showStation.value ? form.stationId : null
  try {
    if (isEdit.value) {
      await updateUser(props.target.id, { nickname: form.nickname, role: form.role, stationId })
      ElMessage.success('账号已更新')
      emit('saved')
    } else {
      const created = await createUser({ phone: form.phone, nickname: form.nickname, role: form.role, stationId })
      ElMessage.success('账号已创建，请记录一次性初始密码')
      emit('created', created)
    }
    close()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="isEdit ? '编辑账号' : '新建账号'"
    width="480px"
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
        label="手机号"
        prop="phone"
      >
        <el-input
          v-model="form.phone"
          :disabled="isEdit"
          maxlength="11"
          inputmode="numeric"
          placeholder="请输入 11 位手机号"
        />
      </el-form-item>
      <el-form-item
        label="昵称"
        prop="nickname"
      >
        <el-input
          v-model="form.nickname"
          maxlength="20"
          show-word-limit
          placeholder="1~20 个字符"
        />
      </el-form-item>
      <el-form-item
        label="角色"
        prop="role"
      >
        <el-select
          v-if="!roleLocked"
          v-model="form.role"
          class="sems-form-full"
          placeholder="请选择角色"
        >
          <el-option
            v-for="opt in ADMIN_ROLE_OPTIONS"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
        <el-input
          v-else
          :model-value="enumLabel(ROLE, form.role)"
          disabled
        />
        <div
          v-if="roleLocked"
          class="sems-form-hint"
        >
          {{ props.self ? '不能修改当前登录账号的角色' : '普通用户账号只能修改昵称' }}
        </div>
      </el-form-item>
      <el-form-item
        v-if="showStation"
        label="绑定站点"
        prop="stationId"
      >
        <StationSelect
          v-model="form.stationId"
          show-stock
          class="sems-form-full"
        />
      </el-form-item>
      <el-alert
        v-if="isEdit && scopeChanged"
        type="warning"
        show-icon
        :closable="false"
        title="修改角色或站点会使其当前登录失效，该账号需重新登录。"
      />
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
        {{ isEdit ? '保存' : '创建账号' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-form-full {
  width: 100%;
}

.sems-form-hint {
  margin-top: var(--sems-space-1);
  font-size: 12px;
  color: var(--sems-text-secondary);
}
</style>
