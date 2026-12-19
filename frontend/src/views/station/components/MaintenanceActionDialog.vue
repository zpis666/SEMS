<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { completeRepair, repairBag, scrapBag } from '@/api/maintenance'
import { notifyError } from '@/views/station/helpers'
import { isValidBagCode, normalizeBagCode } from '@/utils/bagCode'

// PG-14 维修报废对话框（T11 报修、T12 修复完成、T13 报废）。字段照 RepairReq / RepairDoneReq / ScrapReq。
// 袋码输入复用 normalizeBagCode / isValidBagCode；4006（复用次数已达上限）时给出"直接报废"快捷入口。
const props = defineProps({
  action: {
    type: String,
    required: true,
    validator: (value) => ['repair', 'done', 'scrap'].includes(value),
  },
  bagCode: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['close', 'done', 'switch-scrap'])

const TITLES = { repair: '报修', done: '修复完成', scrap: '报废' }
const TEXT_LABELS = { repair: '破损描述', done: '备注（选填）', scrap: '报废原因' }
const TEXT_LIMITS = { repair: 200, done: 300, scrap: 200 }
const TEXT_TIPS = {
  repair: '报修后袋转为维修中，本站库存减 1。',
  done: '修复完成后袋进入回收消毒中，须重新消毒合格后才能回到空闲。',
  scrap: '报废后袋不可再使用，会关闭未结的维修记录。',
}

const visible = ref(true)
const submitting = ref(false)
const limitHit = ref(false)
const formRef = ref(null)
const form = reactive({ bagCode: props.bagCode, text: '' })

const title = computed(() => TITLES[props.action])
const textLabel = computed(() => TEXT_LABELS[props.action])

const rules = computed(() => ({
  bagCode: [
    { required: true, message: '请输入袋码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (isValidBagCode(normalizeBagCode(value))) callback()
        else callback(new Error('袋码格式或校验位不正确'))
      },
      trigger: 'blur',
    },
  ],
  text: [
    {
      validator: (_rule, value, callback) => {
        const text = String(value ?? '').trim()
        if (props.action !== 'done' && !text) callback(new Error(`请填写${textLabel.value}`))
        else if (text.length > TEXT_LIMITS[props.action]) callback(new Error(`不超过 ${TEXT_LIMITS[props.action]} 字符`))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}))

function onBlurCode() {
  form.bagCode = normalizeBagCode(form.bagCode)
}

function close() {
  visible.value = false
}

async function submit() {
  const valid = await formRef.value?.validate().then(() => true).catch(() => false)
  if (!valid) return
  const code = normalizeBagCode(form.bagCode)
  const text = form.text.trim()

  if (props.action === 'scrap') {
    try {
      await ElMessageBox.confirm(`报废后袋 ${code} 将不可再使用。确定要报废吗？`, '确认报废', {
        type: 'warning',
        confirmButtonText: '确认报废',
        cancelButtonText: '取消',
      })
    } catch {
      return // 取消
    }
  }

  submitting.value = true
  limitHit.value = false
  try {
    if (props.action === 'repair') {
      await repairBag(code, { description: text }, { silent: true })
      ElMessage.success(`袋 ${code} 已报修`)
    } else if (props.action === 'done') {
      await completeRepair(code, { remark: text || null }, { silent: true })
      ElMessage.success(`袋 ${code} 修复完成，请重新消毒`)
    } else {
      await scrapBag(code, { reason: text }, { silent: true })
      ElMessage.success(`袋 ${code} 已报废`)
    }
    emit('done')
    close()
  } catch (err) {
    if (err?.code === 4006) limitHit.value = true
    else notifyError(err)
  } finally {
    submitting.value = false
  }
}

function switchToScrap() {
  emit('switch-scrap', normalizeBagCode(form.bagCode))
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="480px"
    append-to-body
    destroy-on-close
    @closed="emit('close')"
  >
    <p class="sems-maint-dialog__tip">
      {{ TEXT_TIPS[action] }}
    </p>
    <el-alert
      v-if="limitHit"
      type="warning"
      show-icon
      :closable="false"
      class="sems-maint-dialog__limit"
      title="该袋复用次数已达上限（4006），须报废处理。"
    >
      <el-button
        type="danger"
        plain
        size="small"
        @click="switchToScrap"
      >
        直接报废
      </el-button>
    </el-alert>
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="sems-maint-dialog__form"
      @submit.prevent="submit"
    >
      <el-form-item
        label="袋码"
        prop="bagCode"
      >
        <el-input
          v-model="form.bagCode"
          class="sems-maint-dialog__code"
          placeholder="扫码或输入袋码"
          autocomplete="off"
          maxlength="40"
          inputmode="text"
          clearable
          @blur="onBlurCode"
          @keyup.enter="submit"
        />
      </el-form-item>
      <el-form-item
        :label="textLabel"
        prop="text"
      >
        <el-input
          v-model="form.text"
          type="textarea"
          :rows="3"
          :maxlength="TEXT_LIMITS[action]"
          show-word-limit
          :placeholder="action === 'done' ? '可填写修复说明' : `请填写${textLabel}`"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="close">
        取消
      </el-button>
      <el-button
        :type="action === 'scrap' ? 'danger' : 'primary'"
        :plain="action === 'scrap'"
        :loading="submitting"
        @click="submit"
      >
        {{ action === 'scrap' ? '确认报废' : `确认${title}` }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-maint-dialog__tip {
  margin: 0 0 var(--sems-space-4);
  padding: 10px var(--sems-space-3);
  border-radius: var(--sems-radius-sm);
  background-color: var(--sems-bg-page);
  color: var(--sems-text-regular);
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
}

.sems-maint-dialog__limit {
  margin-bottom: var(--sems-space-3);
}

.sems-maint-dialog__limit :deep(.el-alert__content) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-maint-dialog__form :deep(.el-form-item:last-child) {
  margin-bottom: 0;
}

.sems-maint-dialog__code :deep(.el-input__inner) {
  font-family: var(--sems-font-mono);
  letter-spacing: 0.01em;
}
</style>
