<script setup>
import { computed } from 'vue'
import CodeText from '@/components/CodeText.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { errorText } from '@/constants/errors'

// 批量结果（UI-07、SDS 10.6.2）：顶部 共 / 成功 / 失败 三个数字，失败行浅红底 + 中文原因；
// "仅保留失败项"把失败袋码 emit 给页面，页面用 ScanInput.setCodes 放回清单重提（NFR-USE-07）。
// result 结构照后端 BatchResultVO：{ total, success, failed, items: [{ bagCode, success, code, message }] }
const props = defineProps({
  result: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['retain-failed'])

const FAILED_ROW = 'sems-batch-row-failed'

const rows = computed(() =>
  (props.result?.items ?? []).map((item) => ({
    bagCode: item.bagCode,
    ok: item.success === true,
    status: item.success === true ? '成功' : '失败',
    reason: item.success === true ? '已处理' : errorText(item.code, item.message),
  })),
)

const failedCodes = computed(() => rows.value.filter((row) => !row.ok).map((row) => row.bagCode))

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 180, slot: 'bagCode', primary: true },
  { prop: 'status', label: '结果', width: 96, slot: 'status' },
  { prop: 'reason', label: '说明', minWidth: 200, slot: 'reason' },
]

function rowClass(row) {
  return row.ok ? '' : FAILED_ROW
}

function retainFailed() {
  emit('retain-failed', failedCodes.value)
}
</script>

<template>
  <div
    v-if="result"
    class="sems-batch-result"
  >
    <div class="sems-batch-result__summary">
      <div class="sems-batch-result__cell">
        <span class="sems-muted">共</span>
        <strong class="sems-num">{{ result.total }}</strong>
      </div>
      <div class="sems-batch-result__cell is-success">
        <span class="sems-muted">成功</span>
        <strong class="sems-num">{{ result.success }}</strong>
      </div>
      <div class="sems-batch-result__cell is-danger">
        <span class="sems-muted">失败</span>
        <strong class="sems-num">{{ result.failed }}</strong>
      </div>
    </div>

    <ResponsiveTable
      :data="rows"
      :columns="columns"
      :row-class="rowClass"
      row-key="bagCode"
      empty-text="没有逐袋结果"
    >
      <template #bagCode="{ row }">
        <CodeText :value="row.bagCode" />
      </template>
      <template #status="{ row }">
        <el-tag
          disable-transitions
          :type="row.ok ? 'success' : 'danger'"
          effect="light"
          size="small"
        >
          {{ row.status }}
        </el-tag>
      </template>
      <template #reason="{ row }">
        <span :class="row.ok ? 'sems-muted' : 'sems-batch-result__reason'">{{ row.reason }}</span>
      </template>
    </ResponsiveTable>

    <div
      v-if="failedCodes.length"
      class="sems-batch-result__footer"
    >
      <el-button
        type="primary"
        plain
        @click="retainFailed"
      >
        仅保留失败项（{{ failedCodes.length }} 只）
      </el-button>
    </div>
  </div>
</template>

<style scoped>
.sems-batch-result {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-batch-result__summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sems-space-2);
}

.sems-batch-result__cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: var(--sems-space-3);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-batch-result__cell strong {
  font-size: 24px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-batch-result__cell.is-success strong {
  color: var(--sems-color-success);
}

.sems-batch-result__cell.is-danger strong {
  color: var(--sems-color-danger);
}

.sems-batch-result__reason {
  color: var(--sems-color-danger);
}

.sems-batch-result__footer {
  display: flex;
  justify-content: flex-end;
}

/* 失败行浅红底：ResponsiveTable 的行与卡片都带此类，样式需穿透子组件 */
:deep(.sems-batch-row-failed > td.el-table__cell) {
  background-color: var(--sems-color-danger-soft);
}

:deep(.sems-batch-row-failed) {
  background-color: var(--sems-color-danger-soft);
}
</style>
