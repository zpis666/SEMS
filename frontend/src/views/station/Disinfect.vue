<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Drizzling, Lightning, Sunny } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import DisinfectRecords from '@/views/station/components/DisinfectRecords.vue'
import { submitDisinfection } from '@/api/disinfect'
import { DISINFECT_METHOD, enumOptions } from '@/constants/enums'
import { hasUseLimit, notifyError, uniqueCodes } from '@/views/station/helpers'
import './station.css'

// PG-13 消毒登记（FR-M4-06，T09/T10）：先选消毒方法（C-16）→ 逐袋扫码（默认合格）→
// 行内切换不合格并填写缺陷说明（必填）→ 批量提交 → 批次号与逐袋结果。
const router = useRouter()

const METHOD_ICONS = { UV: Sunny, SPRAY: Drizzling, HEAT: Lightning }
const METHODS = enumOptions(DISINFECT_METHOD).map((option) => ({ ...option, icon: METHOD_ICONS[option.value] }))

const method = ref('')
const codes = ref([])
// 逐袋状态按袋码保存；清单增删不丢失已填的缺陷说明
const rows = reactive({})
const submitting = ref(false)
const result = ref(null)
const panel = ref(null)

function ensureRows(list) {
  for (const code of list) {
    if (!rows[code]) rows[code] = { result: 'PASS', defectDesc: '' }
  }
}

watch(codes, ensureRows, { immediate: true })

const invalidCodes = computed(() =>
  codes.value.filter((code) => rows[code]?.result === 'FAIL' && !rows[code].defectDesc.trim()),
)

async function submit() {
  if (!method.value || !codes.value.length || submitting.value) return
  if (invalidCodes.value.length) {
    ElMessage.warning(`以下不合格袋码须填写缺陷说明：${invalidCodes.value.join('、')}`)
    return
  }
  const submitted = [...codes.value]
  const items = submitted.map((code) => {
    const row = rows[code]
    return row.result === 'FAIL'
      ? { bagCode: code, result: 'FAIL', defectDesc: row.defectDesc.trim() }
      : { bagCode: code, result: 'PASS' }
  })
  submitting.value = true
  try {
    const res = await submitDisinfection({ method: method.value, items }, { silent: true })
    result.value = res
    codes.value = []
    // 成功的袋不再需要保留行状态；失败袋留待"仅保留失败项"重提
    const failed = new Set((res.items ?? []).filter((item) => !item.success).map((item) => item.bagCode))
    for (const code of submitted) {
      if (!failed.has(code)) delete rows[code]
    }
    if (res.failed) ElMessage.warning(`消毒登记完成：合格 ${res.success} 只，失败 ${res.failed} 只，失败项见下方`)
    else ElMessage.success(`消毒登记完成：${res.success} 只，批次号 ${res.batchNo}`)
  } catch (err) {
    notifyError(err)
  } finally {
    submitting.value = false
    panel.value?.focus()
  }
}

function retainFailed(failed) {
  codes.value = uniqueCodes(failed)
  result.value = null
  panel.value?.focus()
}

function goScrap() {
  router.push('/station/maintenance')
}
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="消毒登记"
      subtitle="先选消毒方法，再逐袋扫码并标记合格或不合格"
    />

    <div class="sems-card">
      <h2 class="sems-station-section-title">
        1. 消毒方法
      </h2>
      <div
        class="sems-disinfect__methods"
        role="radiogroup"
        aria-label="消毒方法"
      >
        <button
          v-for="item in METHODS"
          :key="item.value"
          type="button"
          role="radio"
          :aria-checked="method === item.value ? 'true' : 'false'"
          class="sems-disinfect__method"
          :class="{ 'is-active': method === item.value }"
          @click="method = item.value"
        >
          <el-icon :size="20">
            <component :is="item.icon" />
          </el-icon>
          <span>{{ item.label }}</span>
        </button>
      </div>
    </div>

    <div class="sems-card sems-disinfect__scan">
      <h2 class="sems-station-section-title">
        2. 扫码清单
      </h2>
      <p
        v-if="!method"
        class="sems-muted"
      >
        请先选择消毒方法，选择后即可扫码。
      </p>
      <BatchScanPanel
        ref="panel"
        v-model="codes"
        placeholder="扫码或输入袋码后回车，默认合格"
        submit-label="提交消毒"
        :disabled="!method"
        :submit-disabled="!method"
        :submitting="submitting"
        @submit="submit"
      >
        <template #row="{ code }">
          <div class="sems-disinfect__row">
            <el-radio-group
              v-model="rows[code].result"
              size="small"
              :aria-label="`袋码 ${code} 消毒结果`"
            >
              <el-radio-button value="PASS">
                合格
              </el-radio-button>
              <el-radio-button value="FAIL">
                不合格
              </el-radio-button>
            </el-radio-group>
            <el-input
              v-if="rows[code].result === 'FAIL'"
              v-model="rows[code].defectDesc"
              size="small"
              maxlength="200"
              placeholder="缺陷说明（必填）"
              :aria-label="`袋码 ${code} 缺陷说明`"
              :class="{ 'is-invalid': !rows[code].defectDesc.trim() }"
              class="sems-disinfect__defect"
            />
          </div>
        </template>
      </BatchScanPanel>

      <template v-if="result">
        <div class="sems-disinfect__batch">
          <span class="sems-muted">批次号</span>
          <CodeText
            :value="result.batchNo"
            copyable
          />
        </div>
        <div
          v-if="hasUseLimit(result)"
          class="sems-disinfect__limit"
        >
          <el-alert
            type="warning"
            show-icon
            :closable="false"
            title="有袋复用次数已达上限（4006），须报废，不能回到空闲。"
          />
          <el-button
            type="primary"
            plain
            @click="goScrap"
          >
            前往维修报废
          </el-button>
        </div>
        <BatchResultTable
          :result="result"
          @retain-failed="retainFailed"
        />
      </template>
    </div>

    <div class="sems-card">
      <h2 class="sems-station-section-title">
        消毒记录
      </h2>
      <DisinfectRecords />
    </div>
  </div>
</template>

<style scoped>
.sems-disinfect__methods {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sems-space-2);
}

.sems-disinfect__method {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-2);
  min-height: 56px;
  padding: var(--sems-space-3);
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
  color: var(--sems-text-regular);
  font: inherit;
  cursor: pointer;
}

.sems-disinfect__method .el-icon {
  color: var(--sems-text-secondary);
}

.sems-disinfect__method:hover {
  border-color: var(--sems-color-primary);
}

.sems-disinfect__method.is-active {
  border-color: var(--sems-color-primary);
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-color-primary);
  font-weight: 600;
}

.sems-disinfect__method.is-active .el-icon {
  color: var(--sems-color-primary);
}

.sems-disinfect__method:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-disinfect__scan {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-disinfect__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-disinfect__defect {
  width: 240px;
  max-width: 100%;
}

.sems-disinfect__defect.is-invalid :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--sems-color-danger) inset;
}

.sems-disinfect__batch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-disinfect__limit {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sems-space-2);
}

@media (max-width: 767px) {
  .sems-disinfect__methods {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }

  .sems-disinfect__defect {
    width: 100%;
  }
}
</style>
