<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { startOrder } from '@/api/order'
import { FALLBACK_TEXT } from '@/constants/errors'
import { EXPRESS_COMPANY, enumOptions } from '@/constants/enums'
import {
  PARCEL_COUNT_MAX,
  PARCEL_COUNT_MIN,
  PHONE_PATTERN,
  PICKUP_CODES_PATTERN,
  RECIPIENT_NAME_MAX,
  TRACKING_NO_PATTERN,
} from '@/constants/limits'

// 启用登记表单（PG-08，T04，基线 4.4）：按订单类型切换字段。
// 必填与格式以 C-29 为准；后端仍做最终校验（3001 / 4007），前端先拦截。
const props = defineProps({
  orderNo: {
    type: String,
    required: true,
  },
  orderType: {
    type: String,
    required: true,
  },
})

const emit = defineEmits(['done', 'reload'])

const EXPRESS_OPTIONS = enumOptions(EXPRESS_COMPANY)
const isSend = computed(() => props.orderType === 'SEND')

const formRef = ref(null)
const submitting = ref(false)
const alertText = ref('')
// 4007 运单号重复：显示在运单号字段下，修改运单号后清除
const trackingError = ref('')

const form = reactive({
  pickupCodes: '',
  parcelCount: '',
  expressCompany: '',
  trackingNo: '',
  recipientName: '',
  recipientPhone: '',
})

watch(
  () => form.trackingNo,
  () => {
    trackingError.value = ''
  },
)

// 数值区间校验：空、非整数或越界都拦截（件数用文本框，inputmode="numeric"）
function intRange(min, max, message) {
  return (_rule, value, callback) => {
    const text = String(value ?? '').trim()
    const n = Number(text)
    if (!/^\d+$/.test(text) || !Number.isInteger(n) || n < min || n > max) callback(new Error(message))
    else callback()
  }
}

const pickupRules = {
  pickupCodes: [{ pattern: PICKUP_CODES_PATTERN, message: '取件码只能包含字母、数字和逗号，最多 100 个字符', trigger: 'blur' }],
  parcelCount: [
    { required: true, message: '请填写包裹件数', trigger: 'blur' },
    { validator: intRange(PARCEL_COUNT_MIN, PARCEL_COUNT_MAX, `包裹件数为 ${PARCEL_COUNT_MIN}~${PARCEL_COUNT_MAX} 的整数`), trigger: 'blur' },
  ],
}

const sendRules = {
  expressCompany: [{ required: true, message: '请选择快递公司', trigger: 'change' }],
  trackingNo: [
    { required: true, message: '请填写运单号', trigger: 'blur' },
    { pattern: TRACKING_NO_PATTERN, message: '运单号为 8~30 位字母或数字', trigger: 'blur' },
  ],
  recipientName: [
    { required: true, whitespace: true, message: '请填写收件人姓名', trigger: 'blur' },
    { max: RECIPIENT_NAME_MAX, message: `收件人姓名不能超过 ${RECIPIENT_NAME_MAX} 个字符`, trigger: 'blur' },
  ],
  recipientPhone: [
    { required: true, message: '请填写收件人手机号', trigger: 'blur' },
    { pattern: PHONE_PATTERN, message: '收件人手机号格式不正确', trigger: 'blur' },
  ],
}

const rules = computed(() => (isSend.value ? sendRules : pickupRules))

// 请求体按类型只带本类型字段，其余显式置 null（StartReq 字段均可空）
function buildPayload() {
  if (isSend.value) {
    return {
      pickupCodes: null,
      parcelCount: null,
      expressCompany: form.expressCompany,
      trackingNo: form.trackingNo.trim(),
      recipientName: form.recipientName.trim(),
      recipientPhone: form.recipientPhone.trim(),
    }
  }
  return {
    pickupCodes: form.pickupCodes.trim() || null,
    parcelCount: Number(form.parcelCount),
    expressCompany: null,
    trackingNo: null,
    recipientName: null,
    recipientPhone: null,
  }
}

async function submit() {
  trackingError.value = ''
  alertText.value = ''
  const valid = await formRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await startOrder(props.orderNo, buildPayload(), { silent: true })
    ElMessage.success('启用登记成功')
    emit('done')
  } catch (err) {
    if (err?.code === 4007) {
      trackingError.value = '运单号重复，该运单号已登记过，请核对后重新输入'
    } else {
      alertText.value = err?.message || FALLBACK_TEXT
    }
    // 订单状态已变化（如被站点或管理员处理）：通知父页面重拉详情
    if (err?.code === 4005) emit('reload')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-form
    ref="formRef"
    :model="form"
    :rules="rules"
    label-position="top"
    class="sems-start-form"
    @submit.prevent="submit"
  >
    <el-alert
      v-if="alertText"
      class="sems-start-form__alert"
      type="error"
      :closable="false"
      show-icon
      :title="alertText"
    />

    <template v-if="isSend">
      <el-form-item
        label="快递公司"
        prop="expressCompany"
      >
        <el-select
          v-model="form.expressCompany"
          class="sems-start-form__full"
          placeholder="请选择快递公司"
        >
          <el-option
            v-for="option in EXPRESS_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item
        label="运单号"
        prop="trackingNo"
        :error="trackingError"
      >
        <el-input
          v-model="form.trackingNo"
          maxlength="30"
          autocomplete="off"
          placeholder="8~30 位字母或数字"
          clearable
        />
      </el-form-item>
      <el-form-item
        label="收件人姓名"
        prop="recipientName"
      >
        <el-input
          v-model="form.recipientName"
          :maxlength="RECIPIENT_NAME_MAX"
          autocomplete="off"
          placeholder="1~20 个字符"
          clearable
        />
      </el-form-item>
      <el-form-item
        label="收件人手机号"
        prop="recipientPhone"
      >
        <el-input
          v-model="form.recipientPhone"
          maxlength="11"
          inputmode="numeric"
          autocomplete="off"
          placeholder="11 位手机号，提交后只显示掩码"
          clearable
        />
      </el-form-item>
    </template>

    <template v-else>
      <el-form-item
        label="取件码（选填）"
        prop="pickupCodes"
      >
        <el-input
          v-model="form.pickupCodes"
          maxlength="100"
          autocomplete="off"
          placeholder="字母、数字或逗号，如 A12,B34"
          clearable
        />
      </el-form-item>
      <el-form-item
        label="包裹件数"
        prop="parcelCount"
      >
        <el-input
          v-model="form.parcelCount"
          maxlength="2"
          inputmode="numeric"
          autocomplete="off"
          placeholder="1~10"
          clearable
        />
      </el-form-item>
    </template>

    <el-button
      type="primary"
      class="sems-start-form__submit"
      :loading="submitting"
      @click="submit"
    >
      提交启用登记
    </el-button>
  </el-form>
</template>

<style scoped>
.sems-start-form {
  min-width: 0;
}

.sems-start-form :deep(.el-form-item) {
  margin-bottom: var(--sems-space-4);
}

.sems-start-form :deep(.el-form-item__label) {
  padding-bottom: 4px;
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-start-form__alert {
  margin-bottom: var(--sems-space-3);
}

.sems-start-form__full {
  width: 100%;
}

/* 触控目标不小于 44px（视觉规范第 4 节） */
.sems-start-form :deep(.el-input__wrapper),
.sems-start-form :deep(.el-select__wrapper) {
  min-height: 44px;
}

.sems-start-form__submit {
  width: 100%;
  height: 44px;
  margin-top: var(--sems-space-1);
}
</style>
