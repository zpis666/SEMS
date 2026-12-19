<script setup>
import { computed, ref, watch } from 'vue'
import CodeText from '@/components/CodeText.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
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

// 结果摘要随每次提交重新计数：三个数字错落出现；同一批结果只播一次
const root = ref(null)
const { runOr } = useGsap(root)
let shownKey = ''

watch(
  () => props.result,
  (next) => {
    if (!next) {
      shownKey = ''
      return
    }
    const key = `${next.batchNo ?? ''}|${next.total}|${next.success}|${next.failed}|${next.items?.[0]?.bagCode ?? ''}`
    if (key === shownKey) return
    shownKey = key
    runOr(
      () => {
        const cells = root.value?.querySelectorAll('.sems-batch-result__cell')
        if (cells?.length) gsap.from(cells, { y: 10, autoAlpha: 0, duration: 0.55, stagger: 0.07, ease: 'sems-out', clearProps: 'transform,opacity,visibility' })
      },
      () => {},
    )
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    v-if="result"
    ref="root"
    class="sems-batch-result"
  >
    <div class="sems-batch-result__summary">
      <div class="sems-batch-result__cell">
        <span class="sems-batch-result__label">共</span>
        <strong class="sems-num">{{ result.total }}</strong>
      </div>
      <div class="sems-batch-result__cell is-success">
        <span class="sems-batch-result__label">成功</span>
        <strong class="sems-num">{{ result.success }}</strong>
      </div>
      <div class="sems-batch-result__cell is-danger">
        <span class="sems-batch-result__label">失败</span>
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
  gap: 2px;
  padding: var(--sems-space-3) var(--sems-space-4);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-batch-result__label {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-batch-result__cell strong {
  font-size: var(--sems-text-3xl);
  font-weight: 600;
  line-height: var(--sems-leading-tight);
  letter-spacing: -0.02em;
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
