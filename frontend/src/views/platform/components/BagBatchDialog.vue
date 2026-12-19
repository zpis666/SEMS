<script setup>
import { reactive, ref, watch } from 'vue'
import CodeText from '@/components/CodeText.vue'
import ResultCard from '@/components/ResultCard.vue'
import StationSelect from '@/components/StationSelect.vue'
import { createBagBatch } from '@/api/bag'
import { BAG_SPEC, enumOptions } from '@/constants/enums'
import { BAG_CREATE_MAX } from '@/constants/limits'
import { downloadBatchZip } from '@/views/platform/downloads'

// 批量建档（PG-21、UC-P-02、T00）：站点、规格、数量（1~C-08）→ 批次号与袋码清单 → 下载二维码 ZIP。
// 建档后袋为待入库（PENDING_IN），实物到站后由站管入库。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'created'])

const SPEC_OPTIONS = enumOptions(BAG_SPEC)
const formRef = ref(null)
const submitting = ref(false)
const zipBusy = ref(false)
const result = ref(null)
const form = reactive({ stationId: null, spec: 'M', count: 10 })

const rules = {
  stationId: [{ required: true, message: '请选择站点', trigger: 'change' }],
  spec: [{ required: true, message: '请选择规格', trigger: 'change' }],
  count: [
    { required: true, message: '请输入数量', trigger: 'change' },
    { type: 'number', min: 1, max: BAG_CREATE_MAX, message: `数量须在 1~${BAG_CREATE_MAX} 之间`, trigger: 'change' },
  ],
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    result.value = null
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
  try {
    result.value = await createBagBatch({ stationId: form.stationId, spec: form.spec, count: form.count })
    emit('created', result.value)
  } catch {
    // 错误已由请求层提示（如 4009 站点已停用），留在表单内便于修改后重提
  } finally {
    submitting.value = false
  }
}

async function onDownload() {
  if (!result.value || zipBusy.value) return
  zipBusy.value = true
  try {
    await downloadBatchZip(result.value.batchNo)
  } catch {
    // 错误已由请求层提示
  } finally {
    zipBusy.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="result ? '建档结果' : '批量建档'"
    width="560px"
    :close-on-click-modal="false"
    destroy-on-close
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <template v-if="!result">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
      >
        <el-form-item
          label="所属站点"
          prop="stationId"
        >
          <StationSelect
            v-model="form.stationId"
            show-stock
            class="sems-form-full"
          />
        </el-form-item>
        <el-form-item
          label="规格"
          prop="spec"
        >
          <el-radio-group v-model="form.spec">
            <el-radio-button
              v-for="opt in SPEC_OPTIONS"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item
          label="数量"
          prop="count"
        >
          <el-input-number
            v-model="form.count"
            :min="1"
            :max="BAG_CREATE_MAX"
            :precision="0"
            controls-position="right"
            class="sems-form-full"
          />
          <div class="sems-form-hint">
            单次最多 {{ BAG_CREATE_MAX }} 只（含二维码 ZIP）；建档后袋为待入库，实物到站后由站管入库。
          </div>
        </el-form-item>
      </el-form>
    </template>

    <template v-else>
      <ResultCard
        type="success"
        :title="`已建档 ${result.count} 只`"
        :description="`批次号 ${result.batchNo}`"
      >
        <template #actions>
          <el-button
            type="primary"
            :loading="zipBusy"
            @click="onDownload"
          >
            下载二维码 ZIP
          </el-button>
        </template>
      </ResultCard>
      <div class="sems-codes">
        <div class="sems-codes__title">
          袋码清单
        </div>
        <ul
          class="sems-codes__list"
          data-testid="bag-code-list"
        >
          <li
            v-for="code in result.bagCodes"
            :key="code"
          >
            <CodeText :value="code" />
          </li>
        </ul>
      </div>
    </template>

    <template #footer>
      <template v-if="!result">
        <el-button @click="close">
          取消
        </el-button>
        <el-button
          type="primary"
          :loading="submitting"
          @click="submit"
        >
          开始建档
        </el-button>
      </template>
      <el-button
        v-else
        @click="close"
      >
        关闭
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-form-full {
  width: 100%;
}

.sems-form-hint {
  width: 100%;
  margin-top: var(--sems-space-1);
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-codes {
  margin-top: var(--sems-space-3);
}

.sems-codes__title {
  margin-bottom: var(--sems-space-2);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-codes__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sems-space-2) var(--sems-space-3);
  max-height: 240px;
  margin: 0;
  padding: var(--sems-space-3);
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

@media (max-width: 767px) {
  .sems-codes__list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
