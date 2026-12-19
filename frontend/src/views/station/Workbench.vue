<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Box, DocumentChecked, MagicStick, Refresh, RefreshRight, Switch, Tools } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import StatCard from '@/components/StatCard.vue'
import PendingRecycleList from '@/views/station/components/PendingRecycleList.vue'
import { getStationInventory } from '@/api/station'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
import { useWsEvent } from '@/utils/useWsEvent'
import { useUserStore } from '@/stores/user'
import { BAG_STATUS } from '@/constants/status'
import { usePendingRecycles } from '@/views/station/usePendingRecycles'
import './station.css'

// PG-10 工作台（SDS 10.6.2）：库存 KPI、库存分布、低库存预警、待回收列表与快捷入口。
// 订阅 STOCK_CHANGED、TODO_CHANGED 与 ws:resync：消息只作为"有变化"的通知，收到后重新取数。
// 本页时刻（视觉规范第 9.2 节）：库存分布条从 0 展开到各状态占比；待回收列表每项错落入场。
const router = useRouter()
const user = useUserStore()

const stationId = computed(() => user.profile?.stationId ?? null)

const root = ref(null)
const { runOr } = useGsap(root)

const inventory = ref(null)
const invLoading = ref(false)
const invError = ref('')
const { items: pendingItems, loading: pendingLoading, error: pendingError, load: loadPending } = usePendingRecycles()

async function loadInventory() {
  if (stationId.value == null) {
    invError.value = '当前账号未绑定站点，请联系平台管理员'
    return
  }
  invLoading.value = true
  invError.value = ''
  try {
    inventory.value = await getStationInventory(stationId.value, { silent: true })
  } catch (err) {
    invError.value = err?.message || '库存加载失败'
  } finally {
    invLoading.value = false
  }
}

function reloadAll() {
  loadInventory()
  loadPending()
}

// 后端 counts 含全部 8 个袋状态，缺失补 0（SDS 5.3.2）
const count = (status) => (inventory.value ? (inventory.value.counts?.[status] ?? 0) : null)
const belowWarning = computed(() => inventory.value?.belowWarning === true)
const warnThreshold = computed(() => inventory.value?.warnThreshold ?? null)
const availableHint = computed(() => {
  if (!inventory.value) return ''
  if (belowWarning.value) return `低于预警阈值 ${warnThreshold.value}`
  return `预警阈值 ${warnThreshold.value ?? '—'}`
})

// 库存分布：按生命周期顺序列出 8 种状态，条上只画数量大于 0 的状态
const distItems = computed(() => {
  const counts = inventory.value?.counts ?? {}
  const rows = Object.keys(BAG_STATUS).map((status) => ({
    status,
    label: BAG_STATUS[status].label,
    count: Number(counts[status] ?? 0),
  }))
  const total = rows.reduce((sum, item) => sum + item.count, 0)
  return rows.map((item) => ({
    ...item,
    pct: total ? item.count / total : 0,
    pctLabel: `${total ? ((item.count / total) * 100).toFixed(item.count ? 1 : 0) : '0'}%`,
  }))
})
const totalBags = computed(() => distItems.value.reduce((sum, item) => sum + item.count, 0))
const barSegments = computed(() => distItems.value.filter((item) => item.count > 0))
const distAria = computed(() => {
  const parts = barSegments.value.map((item) => `${item.label} ${item.count} 只`)
  return parts.length ? `库存分布：${parts.join('，')}` : '暂无库存分布'
})
const statusClass = (status) => `is-${String(status).toLowerCase()}`

// 分布条展开：条宽由 flex-grow 布局给出（不补间宽度），展开只动各段的 scaleX
const countsKey = computed(() => (inventory.value ? JSON.stringify(inventory.value.counts ?? {}) : ''))
let lastCounts = ''

watch(
  countsKey,
  (key) => {
    if (!key || key === lastCounts) {
      lastCounts = key
      return
    }
    lastCounts = key
    const segments = () => Array.from(root.value?.querySelectorAll('.sems-workbench__seg') ?? [])
    runOr(
      () => {
        const nodes = segments()
        if (nodes.length) {
          gsap.fromTo(
            nodes,
            { scaleX: 0 },
            {
              scaleX: 1,
              duration: 0.7,
              stagger: 0.05,
              ease: 'sems-out',
              clearProps: 'transform,opacity,visibility',
            },
          )
        }
      },
      () => {
        const nodes = segments()
        if (nodes.length) gsap.set(nodes, { scaleX: 1, clearProps: 'transform,opacity,visibility' })
      },
    )
  },
  { flush: 'post' },
)

const quickActions = [
  { label: '新袋入库', icon: Box, path: '/station/stock?tab=stock-in' },
  { label: '回收确认', icon: RefreshRight, path: '/station/recycle' },
  { label: '消毒登记', icon: MagicStick, path: '/station/disinfect' },
  { label: '库存盘点', icon: DocumentChecked, path: '/station/inventory' },
]

// 全部回收：把待回收袋码整体带到回收页（回收页对超上限部分截断并提示）
function recycleAll() {
  const codes = pendingItems.value.map((item) => item.bagCode).join(',')
  router.push({ path: '/station/recycle', query: { codes } })
}

useWsEvent('STOCK_CHANGED', reloadAll)
useWsEvent('TODO_CHANGED', loadPending)
useWsEvent('ws:resync', reloadAll)
onMounted(reloadAll)
</script>

<template>
  <div
    ref="root"
    class="sems-page sems-workbench"
  >
    <PageHeader
      title="工作台"
      subtitle="本站库存、待回收与常用操作"
    />

    <PageState
      :error="invError"
      :empty="false"
      @retry="loadInventory"
    >
      <div class="sems-workbench__body">
        <el-alert
          v-if="belowWarning"
          type="warning"
          show-icon
          :closable="false"
          title="可用库存低于预警阈值"
          :description="`当前可用 ${inventory?.available ?? 0} 只，预警阈值 ${warnThreshold} 只。请及时入库或与其他站点调拨。`"
        />

        <div class="sems-kpi-grid">
          <StatCard
            label="可用库存"
            :value="inventory ? inventory.available : null"
            :icon="Box"
            :hint="availableHint"
            :hint-type="belowWarning ? 'danger' : 'info'"
            :tone="belowWarning ? 'danger' : ''"
            :loading="invLoading && !inventory"
          />
          <StatCard
            label="回收消毒中"
            :value="count('RECYCLING')"
            :icon="Refresh"
            :loading="invLoading && !inventory"
          />
          <StatCard
            label="维修中"
            :value="count('REPAIRING')"
            :icon="Tools"
            :loading="invLoading && !inventory"
          />
          <StatCard
            label="调拨在途"
            :value="count('TRANSFERRING')"
            :icon="Switch"
            :loading="invLoading && !inventory"
          />
          <StatCard
            label="待回收"
            :value="pendingLoading && !pendingItems.length ? null : pendingItems.length"
            :icon="RefreshRight"
            hint="申报归还到本站"
            :loading="pendingLoading && !pendingItems.length"
          />
        </div>

        <div class="sems-workbench__cols">
          <section class="sems-card sems-workbench__dist">
            <div class="sems-card__head">
              <div>
                <h2 class="sems-card__title">
                  库存分布
                </h2>
                <p class="sems-card__sub">
                  本站全部 {{ totalBags }} 只快递袋按状态占比
                </p>
              </div>
            </div>
            <PageState
              :loading="invLoading || !inventory"
              :empty="!inventory"
              empty-text="暂无库存数据"
              empty-glyph="bag"
              :error="''"
              @retry="loadInventory"
            >
              <div
                class="sems-bar sems-workbench__bar"
                role="img"
                :aria-label="distAria"
              >
                <span
                  v-for="seg in barSegments"
                  :key="seg.status"
                  class="sems-bar__seg sems-workbench__seg"
                  :class="statusClass(seg.status)"
                  :style="{ flexGrow: seg.count }"
                />
              </div>
              <ul class="sems-workbench__legend">
                <li
                  v-for="item in distItems"
                  :key="item.status"
                  class="sems-workbench__legend-item"
                  :class="{ 'is-zero': !item.count }"
                >
                  <span
                    class="sems-workbench__dot"
                    :class="statusClass(item.status)"
                    aria-hidden="true"
                  />
                  <span class="sems-workbench__legend-label">{{ item.label }}</span>
                  <strong class="sems-workbench__legend-count sems-num">{{ item.count }}</strong>
                  <span class="sems-workbench__legend-pct sems-num">{{ item.pctLabel }}</span>
                </li>
              </ul>
              <p class="sems-workbench__foot">
                统计本站名下全部 8 种状态；分布条上只显示数量大于 0 的状态。
              </p>
            </PageState>
          </section>

          <section class="sems-card sems-workbench__quick-card">
            <div class="sems-card__head">
              <div>
                <h2 class="sems-card__title">
                  快捷入口
                </h2>
                <p class="sems-card__sub">
                  日常高频操作一步直达
                </p>
              </div>
            </div>
            <div class="sems-workbench__quick">
              <button
                v-for="action in quickActions"
                :key="action.path"
                type="button"
                class="sems-tile sems-workbench__tile"
                @click="router.push(action.path)"
              >
                <el-icon :size="20">
                  <component :is="action.icon" />
                </el-icon>
                <span class="sems-tile__label">{{ action.label }}</span>
              </button>
            </div>
          </section>
        </div>

        <section class="sems-card sems-workbench__pending">
          <div class="sems-card__head">
            <div>
              <h2 class="sems-card__title">
                待回收（申报归还）
              </h2>
              <p class="sems-card__sub">
                用户申报归还到本站、等待回收确认的袋
              </p>
            </div>
            <div
              v-if="pendingItems.length"
              class="sems-card__actions"
            >
              <el-button
                type="primary"
                plain
                @click="recycleAll"
              >
                全部回收
              </el-button>
            </div>
          </div>
          <PendingRecycleList
            mode="navigate"
            :items="pendingItems"
            :loading="pendingLoading"
            :error="pendingError"
            @retry="loadPending"
          />
        </section>
      </div>
    </PageState>
  </div>
</template>

<style scoped>
.sems-workbench__body {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-workbench__cols {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-workbench__cols > * {
  min-width: 0;
}

.sems-workbench__dist {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sems-workbench__dist :deep(.sems-page-state),
.sems-workbench__dist :deep(.sems-page-state__content) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.sems-workbench__bar {
  height: 14px;
}

.sems-workbench__seg {
  flex-basis: 0;
  min-width: 2px;
}

.sems-workbench__legend {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: var(--sems-space-4) 0;
  padding: 0;
  list-style: none;
}

.sems-workbench__foot {
  margin: auto 0 0;
  padding-top: var(--sems-space-3);
  border-top: 1px solid var(--sems-border);
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-workbench__legend-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-regular);
}

.sems-workbench__legend-item.is-zero {
  color: var(--sems-text-placeholder);
}

.sems-workbench__dot {
  flex-shrink: 0;
  align-self: center;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--sems-border-strong);
}

.sems-workbench__legend-item.is-zero .sems-workbench__dot {
  background-color: var(--sems-border);
}

.sems-workbench__legend-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-workbench__legend-count {
  margin-left: auto;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-workbench__legend-item.is-zero .sems-workbench__legend-count {
  color: var(--sems-text-placeholder);
  font-weight: 400;
}

.sems-workbench__legend-pct {
  flex-shrink: 0;
  min-width: 40px;
  text-align: right;
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-workbench__legend-item.is-zero .sems-workbench__legend-pct {
  color: var(--sems-text-placeholder);
}

/* 状态色：与袋状态标签语义一致，仅给分布条段与图例圆点上色 */
.sems-workbench__seg.is-pending_in,
.sems-workbench__dot.is-pending_in {
  background-color: var(--sems-color-info);
}

.sems-workbench__seg.is-idle,
.sems-workbench__dot.is-idle {
  background-color: var(--sems-color-success);
}

.sems-workbench__seg.is-delivering,
.sems-workbench__dot.is-delivering {
  background-color: var(--sems-color-primary);
}

.sems-workbench__seg.is-recycling,
.sems-workbench__dot.is-recycling {
  background-color: var(--sems-color-warning);
}

.sems-workbench__seg.is-repairing,
.sems-workbench__dot.is-repairing {
  background-color: var(--sems-color-danger);
}

.sems-workbench__seg.is-transferring,
.sems-workbench__dot.is-transferring {
  background-color: var(--sems-chart-2);
}

.sems-workbench__seg.is-scrapped,
.sems-workbench__dot.is-scrapped {
  background-color: var(--sems-chart-5);
}

.sems-workbench__seg.is-lost,
.sems-workbench__dot.is-lost {
  background-color: var(--sems-chart-4);
}

.sems-workbench__quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sems-space-2);
}

.sems-workbench__tile {
  width: 100%;
  min-height: 84px;
}

@media (max-width: 1200px) {
  .sems-workbench__cols {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .sems-workbench .sems-kpi-grid > :last-child {
    grid-column: 1 / -1;
  }

  .sems-workbench__legend {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sems-workbench__legend-pct {
    min-width: 36px;
  }
}
</style>
