<script setup>
import { computed, ref, watch } from 'vue'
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
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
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

const root = ref(null)
const { runOr } = useGsap(root)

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

// 结果卡出现时按"上移淡入"入场一次（同页只播一次，不额外制造时刻）
watch(
  result,
  (value) => {
    if (!value) return
    runOr(
      () => {
        const el = root.value?.querySelector('.sems-inventory__result')
        if (el) {
          gsap.from(el, {
            y: 14,
            autoAlpha: 0,
            duration: 0.7,
            ease: 'sems-out',
            clearProps: 'transform,opacity,visibility',
          })
        }
      },
      () => {},
    )
  },
  { flush: 'post' },
)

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
  <div
    ref="root"
    class="sems-page sems-inventory"
  >
    <PageHeader
      title="库存盘点"
      subtitle="扫描本站货架上的全部袋形成实盘清单。提交只生成盘点记录，不修改袋状态。"
    />

    <section class="sems-card sems-station-content-card sems-inventory__scan">
      <div class="sems-card__head">
        <div>
          <h2 class="sems-card__title">
            实盘清单
          </h2>
          <p class="sems-card__sub">
            逐只扫码记录货架上的实物；提交前会再次确认，不会修改任何袋状态。
          </p>
        </div>
      </div>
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
    </section>

    <section
      v-if="result"
      class="sems-card sems-station-content-card sems-inventory__result"
    >
      <div class="sems-card__head sems-inventory__head">
        <div>
          <h2 class="sems-card__title">
            盘点结果
          </h2>
          <p class="sems-card__sub">
            只读结果，不产生状态转移
          </p>
        </div>
        <span class="sems-inventory__checkno">
          <span class="sems-muted">盘点单</span>
          <CodeText :value="result.checkNo" />
        </span>
      </div>

      <div class="sems-kpi-grid sems-inventory__kpis">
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
          :tone="result.diffCount ? 'danger' : ''"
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
        <span>有 <strong class="sems-num">{{ recyclable.length }}</strong> 只盘盈袋可直接回收确认</span>
        <el-button
          type="primary"
          plain
          @click="goRecycle"
        >
          去回收确认
        </el-button>
      </div>

      <div class="sems-inventory__block">
        <h3 class="sems-inventory__subtitle">
          盘亏（账面有、实盘无）<span class="sems-num">{{ missingRows.length }}</span> 只
        </h3>
        <ResponsiveTable
          v-if="missingRows.length"
          :data="missingRows"
          :columns="MISSING_COLUMNS"
          row-key="key"
          empty-text="无盘亏"
        >
          <template #bagCode="{ row }">
            <CodeText :value="row.bagCode" />
          </template>
        </ResponsiveTable>
        <p
          v-else
          class="sems-inventory__none"
        >
          无盘亏袋码。
        </p>
      </div>

      <div class="sems-inventory__block">
        <h3 class="sems-inventory__subtitle">
          盘盈（实盘有、账面无）<span class="sems-num">{{ extraRows.length }}</span> 只
        </h3>
        <ResponsiveTable
          v-if="extraRows.length"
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
        <p
          v-else
          class="sems-inventory__none"
        >
          无盘盈袋码。
        </p>
      </div>
    </section>

    <section class="sems-card sems-station-content-card">
      <div class="sems-card__head">
        <div>
          <h2 class="sems-card__title">
            盘点历史
          </h2>
          <p class="sems-card__sub">
            每次提交只生成盘点记录，展开可查看盘亏与盘盈明细。
          </p>
        </div>
      </div>
      <InventoryHistory ref="historyRef" />
    </section>
  </div>
</template>

<style scoped>
.sems-inventory__scan {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-inventory__scan .sems-card__head {
  margin-bottom: 0;
}

.sems-inventory__result {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-inventory__head {
  margin-bottom: 0;
}

.sems-inventory__checkno {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
  font-size: var(--sems-text-sm);
}

.sems-inventory__kpis {
  --sems-kpi-cols: 3;
}

.sems-inventory__recycle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2) var(--sems-space-3);
  padding: 10px var(--sems-space-4);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-text-primary);
  font-size: var(--sems-text-sm);
}

.sems-inventory__recycle strong {
  font-weight: 600;
  color: var(--sems-color-primary);
}

.sems-inventory__block {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-inventory__subtitle {
  margin: 0;
  font-size: var(--sems-text-base);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
}

.sems-inventory__none {
  margin: 0;
  padding: var(--sems-space-2) 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-placeholder);
}

@media (max-width: 767px) {
  .sems-inventory__kpis > :last-child {
    grid-column: 1 / -1;
  }
}
</style>
