<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck, Document, Tickets, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import StatCard from '@/components/StatCard.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import InventoryHistory from '@/views/station/components/InventoryHistory.vue'
import { submitInventoryCheck } from '@/api/inventory'
import { useUserStore } from '@/stores/user'
import { extraReason, notifyError, recyclableExtraCodes } from '@/views/station/helpers'
import './station.css'

// PG-15 库存盘点（FR-M3-14，SDS 5.3.4）：扫实盘清单 → 二次确认 → 提交。
// 提交只生成盘点记录，不产生任何状态转移；结果页给出账面、实盘、差异数，盘亏与盘盈两张表及处理建议。
const router = useRouter()
const user = useUserStore()
const stationId = computed(() => user.profile?.stationId ?? null)

const codes = ref([])
const remark = ref('')
const submitting = ref(false)
const result = ref(null)
const panel = ref(null)
const historyRef = ref(null)

const missingRows = computed(() =>
  (result.value?.diff?.missing ?? []).map((item) => ({
    key: item.bagCode,
    bagCode: item.bagCode,
    reason: '账面有、实盘无（盘亏）',
  })),
)

const extraRows = computed(() =>
  (result.value?.diff?.extra ?? []).map((item) => ({
    key: item.bagCode,
    bagCode: item.bagCode,
    status: item.status,
    reason: extraReason(item, stationId.value),
  })),
)

const recyclable = computed(() => recyclableExtraCodes(result.value?.diff))

const MISSING_COLUMNS = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'reason', label: '说明', minWidth: 180 },
]

const EXTRA_COLUMNS = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'status', label: '当前状态', width: 120, slot: 'status' },
  { prop: 'reason', label: '盘盈原因', minWidth: 200 },
]

async function submit() {
  if (!codes.value.length || submitting.value) return
  try {
    await ElMessageBox.confirm(
      `提交后生成盘点记录，不会修改袋状态。本次实盘 ${codes.value.length} 只，确定提交吗？`,
      '确认提交盘点',
      {
        type: 'warning',
        confirmButtonText: '提交盘点',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return // 取消
  }
  submitting.value = true
  const note = remark.value.trim()
  try {
    const res = await submitInventoryCheck(
      { bagCodes: [...codes.value], ...(note ? { remark: note } : {}) },
      { silent: true },
    )
    result.value = res
    codes.value = []
    ElMessage.success(`盘点已提交：账面 ${res.bookCount}，实盘 ${res.actualCount}，差异 ${res.diffCount}`)
    historyRef.value?.reload()
  } catch (err) {
    notifyError(err)
  } finally {
    submitting.value = false
    panel.value?.focus()
  }
}

// 盘盈且为配送中或丢失的袋走回收确认（SDS 5.3.4）
function goRecycle() {
  router.push({ path: '/station/recycle', query: { codes: recyclable.value.join(',') } })
}
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="库存盘点"
      subtitle="扫描本站货架上的全部袋形成实盘清单。提交只生成盘点记录，不修改袋状态。"
    />

    <div class="sems-card sems-inventory__scan">
      <h2 class="sems-station-section-title">
        实盘清单
      </h2>
      <el-input
        v-model="remark"
        maxlength="200"
        placeholder="备注（选填）"
        aria-label="盘点备注"
      />
      <BatchScanPanel
        ref="panel"
        v-model="codes"
        placeholder="扫码或输入袋码后回车"
        submit-label="提交盘点"
        :submitting="submitting"
        @submit="submit"
      />
    </div>

    <div
      v-if="result"
      class="sems-card sems-inventory__result"
    >
      <div class="sems-inventory__head">
        <h2 class="sems-station-section-title">
          盘点结果
        </h2>
        <span class="sems-muted">盘点单 <CodeText :value="result.checkNo" /></span>
      </div>

      <div class="sems-inventory__kpis">
        <StatCard
          label="账面数"
          :value="result.bookCount"
          :icon="Document"
          hint="本站空闲袋"
        />
        <StatCard
          label="实盘数"
          :value="result.actualCount"
          :icon="Tickets"
          hint="本次扫描去重后"
        />
        <StatCard
          label="差异数"
          :value="result.diffCount"
          :icon="result.diffCount ? WarningFilled : CircleCheck"
          :hint="result.diffCount ? '存在差异，见下方' : '账实相符'"
          :hint-type="result.diffCount ? 'danger' : 'success'"
        />
      </div>

      <el-alert
        type="info"
        show-icon
        :closable="false"
        title="处理建议"
        description="盘盈中为配送中或丢失的袋，可通过回收确认处理；其余盘盈袋线下处理。盘亏袋保持原状态，由平台管理员线下核实。本次盘点未修改任何袋状态。"
      />

      <div
        v-if="recyclable.length"
        class="sems-inventory__recycle"
      >
        <span class="sems-muted">有 {{ recyclable.length }} 只盘盈袋可直接回收确认</span>
        <el-button
          type="primary"
          plain
          @click="goRecycle"
        >
          去回收确认
        </el-button>
      </div>

      <h3 class="sems-inventory__subtitle">
        盘亏（{{ missingRows.length }} 只）
      </h3>
      <ResponsiveTable
        :data="missingRows"
        :columns="MISSING_COLUMNS"
        row-key="key"
        empty-text="无盘亏"
      >
        <template #bagCode="{ row }">
          <CodeText :value="row.bagCode" />
        </template>
      </ResponsiveTable>

      <h3 class="sems-inventory__subtitle">
        盘盈（{{ extraRows.length }} 只）
      </h3>
      <ResponsiveTable
        :data="extraRows"
        :columns="EXTRA_COLUMNS"
        row-key="key"
        empty-text="无盘盈"
      >
        <template #bagCode="{ row }">
          <CodeText :value="row.bagCode" />
        </template>
        <template #status="{ row }">
          <BagStatusTag
            v-if="row.status !== 'NOT_FOUND'"
            :status="row.status"
          />
          <span
            v-else
            class="sems-muted"
          >库中无此袋</span>
        </template>
      </ResponsiveTable>
    </div>

    <div class="sems-card">
      <h2 class="sems-station-section-title">
        盘点历史
      </h2>
      <InventoryHistory ref="historyRef" />
    </div>
  </div>
</template>

<style scoped>
.sems-inventory__scan {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-inventory__result {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-inventory__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-inventory__head .sems-station-section-title {
  margin-bottom: 0;
}

.sems-inventory__kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sems-space-3);
}

.sems-inventory__recycle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-inventory__subtitle {
  margin: var(--sems-space-2) 0 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

@media (max-width: 767px) {
  .sems-inventory__kpis {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
