<script setup>
import { computed, watch } from 'vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { getAllocation } from '@/api/allocation'
import { ALLOCATION_ITEM_STATUS, ALLOCATION_STATUS, enumLabel } from '@/constants/enums'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { formatDateTime } from '@/utils/format'
import {
  ALLOCATION_ITEM_TYPE,
  ALLOCATION_STATUS_TYPE,
} from '@/views/platform/platformRules'
import { useAsyncData } from '@/views/platform/useAsyncData'
import { usePlatformStations } from '@/views/platform/usePlatformStations'

// 调拨单详情抽屉（PG-23，FR-M3-10）：基本信息、出库 / 核收进度条、逐袋明细。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  allocationId: {
    type: Number,
    default: null,
  },
})

defineEmits(['update:modelValue'])

const { isMobile } = useBreakpoint()
const stations = usePlatformStations()
const detail = useAsyncData(() => getAllocation(props.allocationId, { silent: true }))

watch(
  () => [props.modelValue, props.allocationId],
  ([open, id]) => {
    if (open && id !== null) {
      detail.load()
      stations.load()
    }
  },
)

const order = computed(() => detail.data.value?.order ?? null)
const items = computed(() => detail.data.value?.items ?? [])
const lostCount = computed(() => items.value.filter((item) => item.status === 'LOST').length)

function percent(done, planned) {
  const total = Number(planned) || 0
  if (total <= 0) return 0
  return Math.min(100, Math.round((Number(done) / total) * 100))
}

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'code', primary: true },
  { prop: 'status', label: '明细状态', width: 110, slot: 'status' },
  { prop: 'shippedAt', label: '出库时间', minWidth: 160, formatter: (row) => formatDateTime(row.shippedAt) },
  { prop: 'receivedAt', label: '核收时间', minWidth: 160, formatter: (row) => formatDateTime(row.receivedAt) },
]
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="调拨单详情"
    :size="isMobile ? '100%' : '640px'"
    @update:model-value="(value) => $emit('update:modelValue', value)"
  >
    <PageState
      :loading="detail.loading.value && !detail.data.value"
      :error="detail.error.value"
      :empty="false"
      @retry="detail.load"
    >
      <div
        v-if="order"
        class="sems-alloc-detail"
      >
        <section class="sems-alloc-detail__section">
          <div class="sems-alloc-detail__head">
            <CodeText :value="order.allocationNo" />
            <el-tag
              :type="ALLOCATION_STATUS_TYPE[order.status] ?? 'info'"
              effect="light"
              size="small"
            >
              {{ enumLabel(ALLOCATION_STATUS, order.status) }}
            </el-tag>
          </div>
          <p class="sems-alloc-detail__route">
            {{ stations.nameOf(order.fromStationId) }}
            <span class="sems-muted">→</span>
            {{ stations.nameOf(order.toStationId) }}
          </p>
          <dl class="sems-alloc-detail__fields">
            <dt>计划数量</dt>
            <dd class="sems-num">
              {{ order.plannedCount }}
            </dd>
            <dt>已出库</dt>
            <dd class="sems-num">
              {{ order.shippedCount ?? 0 }}
            </dd>
            <dt>已核收</dt>
            <dd class="sems-num">
              {{ order.receivedCount ?? 0 }}
            </dd>
            <dt>在途遗失</dt>
            <dd class="sems-num">
              {{ lostCount }}
            </dd>
            <dt>出库完成</dt>
            <dd>{{ order.dispatchFinished ? '是' : '否' }}</dd>
            <dt>创建时间</dt>
            <dd>{{ formatDateTime(order.createdAt) }}</dd>
            <dt>出库时间</dt>
            <dd>{{ formatDateTime(order.dispatchedAt) }}</dd>
            <dt>完成时间</dt>
            <dd>{{ formatDateTime(order.completedAt) }}</dd>
            <dt>备注</dt>
            <dd>{{ order.remark || '—' }}</dd>
          </dl>
        </section>

        <section class="sems-alloc-detail__section">
          <div class="sems-alloc-detail__bar">
            <span class="sems-alloc-detail__bar-label">出库进度</span>
            <el-progress
              :percentage="percent(order.shippedCount, order.plannedCount)"
              :stroke-width="10"
            />
            <span class="sems-num sems-muted">{{ order.shippedCount ?? 0 }} / {{ order.plannedCount }}</span>
          </div>
          <div class="sems-alloc-detail__bar">
            <span class="sems-alloc-detail__bar-label">核收进度</span>
            <el-progress
              :percentage="percent(order.receivedCount, order.plannedCount)"
              :stroke-width="10"
            />
            <span class="sems-num sems-muted">{{ order.receivedCount ?? 0 }} / {{ order.plannedCount }}</span>
          </div>
        </section>

        <section class="sems-alloc-detail__section">
          <h3 class="sems-alloc-detail__title">
            明细（{{ items.length }} 只）
          </h3>
          <ResponsiveTable
            :data="items"
            :columns="columns"
            row-key="bagCode"
            empty-text="尚无出库明细"
          >
            <template #code="{ row }">
              <CodeText :value="row.bagCode" />
            </template>
            <template #status="{ row }">
              <el-tag
                :type="ALLOCATION_ITEM_TYPE[row.status] ?? 'info'"
                effect="light"
                size="small"
              >
                {{ enumLabel(ALLOCATION_ITEM_STATUS, row.status) }}
              </el-tag>
            </template>
          </ResponsiveTable>
        </section>
      </div>
    </PageState>
  </el-drawer>
</template>

<style scoped>
.sems-alloc-detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-5);
}

.sems-alloc-detail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-alloc-detail__route {
  margin: var(--sems-space-2) 0 var(--sems-space-3);
  font-size: 15px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-alloc-detail__title {
  margin: 0 0 var(--sems-space-3);
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-alloc-detail__fields {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: 0;
}

.sems-alloc-detail__fields dt {
  color: var(--sems-text-secondary);
}

.sems-alloc-detail__fields dd {
  margin: 0;
  min-width: 0;
  color: var(--sems-text-regular);
  overflow-wrap: anywhere;
}

.sems-alloc-detail__bar {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--sems-space-2);
  margin-bottom: var(--sems-space-2);
}

.sems-alloc-detail__bar-label {
  font-size: 13px;
  color: var(--sems-text-secondary);
}

@media (max-width: 767px) {
  .sems-alloc-detail__bar {
    grid-template-columns: 72px minmax(0, 1fr);
  }

  .sems-alloc-detail__bar .sems-muted {
    grid-column: 2;
  }
}
</style>
