<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { AlarmClock, Box, Tickets, TrendCharts, Van } from '@element-plus/icons-vue'
import ChartPanel from '@/components/ChartPanel.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import StatCard from '@/components/StatCard.vue'
import { getOrderTrend, getStatsOverview, getStockDistribution, getTurnover } from '@/api/stats'
import { STATS_DAYS_DEFAULT } from '@/constants/limits'
import { throttle, useWsEvent } from '@/utils/useWsEvent'
import { formatPercent } from '@/utils/format'
import { gsap } from '@/utils/gsap'
import { useGsap } from '@/utils/useGsap'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { useAsyncData } from '@/views/platform/useAsyncData'
import { DAYS_OPTIONS } from '@/views/platform/platformRules'
import {
  pieTotal,
  readCssVar,
  statusPieOption,
  statusSegments,
  stockOption,
  trendOption,
  turnoverOption,
} from '@/views/platform/dashboardOptions'
import ChartCard from '@/views/platform/components/ChartCard.vue'

// PG-18 数据看板（SDS 10.6.3、UC-P-05）：5 张 KPI 卡 + 4 张图。
// DASHBOARD_CHANGED / STOCK_CHANGED 节流 3 秒重拉（SDS 7.3.5）；ws:resync 立即重拉。
const TURNOVER_TIP = '统计期内已完成的订单数 ÷ 统计时刻循环中的袋数（不含待入库、报废、丢失）；分母为 0 时记 0'
const REFRESH_THROTTLE_MS = 3000

const overview = useAsyncData(() => getStatsOverview({ silent: true }))
const trendDays = ref(STATS_DAYS_DEFAULT)
const turnoverDays = ref(STATS_DAYS_DEFAULT)
const trend = useAsyncData(() => getOrderTrend(trendDays.value, { silent: true }))
const stock = useAsyncData(() => getStockDistribution({ silent: true }))
const turnover = useAsyncData(() => getTurnover(turnoverDays.value, { silent: true }))

const kpi = computed(() => overview.data.value ?? {})
const overdueHint = computed(() => (Number(kpi.value.overdueOrderCount) > 0 ? '需要关注' : ''))

const trendChart = computed(() => (trend.data.value ? trendOption(trend.data.value, readCssVar) : {}))
const stockChart = computed(() => (stock.data.value ? stockOption(stock.data.value, readCssVar) : {}))
const turnoverChart = computed(() => (turnover.data.value ? turnoverOption(turnover.data.value, readCssVar) : {}))
const pieChart = computed(() =>
  overview.data.value ? statusPieOption(overview.data.value.statusDistribution, readCssVar) : {},
)

// 空态：尚未加载成功（含首屏）也按空处理，配合 PageState 在首屏显示骨架屏
const trendEmpty = computed(() => !trend.data.value || trend.data.value.dates.length === 0)
const stockEmpty = computed(() => !stock.data.value || stock.data.value.stations.length === 0)
const turnoverEmpty = computed(() => !turnover.data.value || turnover.data.value.length === 0)
const pieEmpty = computed(() => !overview.data.value || pieTotal(overview.data.value.statusDistribution) === 0)

// 本页"时刻"（视觉规范第 9.2 节）：袋状态分布条从 0 展开到各状态占比。
// 条本身的长度由 flex-grow 按各态数量分配；动画只动 transform（scaleX）与透明度，不动宽度。
const segments = computed(() => statusSegments(overview.data.value?.statusDistribution))
const barSegments = computed(() => segments.value.filter((seg) => seg.count > 0))
const statusBarLabel = computed(() => {
  const list = segments.value.filter((seg) => seg.count > 0)
  return list.length
    ? `袋状态分布：${list.map((seg) => `${seg.label} ${seg.count} 只`).join('，')}`
    : '袋状态分布'
})

const root = ref(null)
const { runOr, q } = useGsap(root)
const { isMobile } = useBreakpoint()
const pieHeight = computed(() => (isMobile.value ? '200px' : '240px'))
let statusBarPlayed = false

watch(
  barSegments,
  (list) => {
    if (!list.length || statusBarPlayed) return
    const segs = q('.sems-status__seg')
    if (!segs.length) return
    statusBarPlayed = true
    runOr(
      () =>
        gsap.fromTo(
          segs,
          { scaleX: 0 },
          { scaleX: 1, duration: 0.7, ease: 'sems-out', stagger: 0.03, clearProps: 'transform', overwrite: true },
        ),
      // 减弱动态效果/测试下不播动画，直接是展开到位的完成态
      () => gsap.set(segs, { clearProps: 'transform' }),
    )
  },
  { flush: 'post' },
)

function refreshAll() {
  overview.load()
  trend.load()
  stock.load()
  turnover.load()
}

const throttledRefresh = throttle(refreshAll, REFRESH_THROTTLE_MS)

useWsEvent('DASHBOARD_CHANGED', throttledRefresh)
useWsEvent('STOCK_CHANGED', throttledRefresh)
useWsEvent('ws:resync', refreshAll)

watch(trendDays, () => trend.load())
watch(turnoverDays, () => turnover.load())

onMounted(refreshAll)
onUnmounted(() => throttledRefresh.cancel())
</script>

<template>
  <div
    ref="root"
    class="sems-page"
  >
    <PageHeader
      title="数据看板"
      subtitle="订单、库存与周转率统计；业务变化后自动刷新"
    >
      <el-button
        :icon="TrendCharts"
        @click="refreshAll"
      >
        刷新
      </el-button>
    </PageHeader>

    <PageState
      :loading="overview.loading.value"
      :error="overview.error.value"
      :empty="false"
      @retry="overview.load"
    >
      <div class="sems-kpi-grid">
        <StatCard
          label="袋总数"
          :value="kpi.totalBags ?? null"
          :icon="Box"
          :loading="!overview.data.value && overview.loading.value"
        />
        <StatCard
          label="今日取袋数"
          :value="kpi.todayBorrowCount ?? null"
          :icon="Van"
          :loading="!overview.data.value && overview.loading.value"
        />
        <StatCard
          label="进行中订单"
          :value="kpi.holdingOrderCount ?? null"
          :icon="Tickets"
          :loading="!overview.data.value && overview.loading.value"
        />
        <StatCard
          label="逾期订单"
          :value="kpi.overdueOrderCount ?? null"
          :icon="AlarmClock"
          :hint="overdueHint"
          hint-type="danger"
          :loading="!overview.data.value && overview.loading.value"
        />
        <el-tooltip
          placement="top"
          :content="TURNOVER_TIP"
        >
          <StatCard
            label="近 30 天周转率"
            :value="kpi.turnover30d === undefined ? null : formatPercent(kpi.turnover30d)"
            :icon="TrendCharts"
            :loading="!overview.data.value && overview.loading.value"
          />
        </el-tooltip>
      </div>
    </PageState>

    <div class="sems-charts">
      <ChartCard
        title="订单趋势"
        :loading="trend.loading.value"
        :error="trend.error.value"
        :empty="trendEmpty"
        empty-text="暂无订单数据"
        @retry="trend.load"
      >
        <template #actions>
          <el-radio-group
            v-model="trendDays"
            size="small"
          >
            <el-radio-button
              v-for="days in DAYS_OPTIONS"
              :key="days"
              :value="days"
            >
              {{ days }} 天
            </el-radio-button>
          </el-radio-group>
        </template>
        <ChartPanel :option="trendChart" />
      </ChartCard>

      <ChartCard
        title="各站库存分布"
        :loading="stock.loading.value"
        :error="stock.error.value"
        :empty="stockEmpty"
        empty-text="暂无站点库存数据"
        @retry="stock.load"
      >
        <ChartPanel :option="stockChart" />
      </ChartCard>

      <ChartCard
        title="站点周转率"
        :loading="turnover.loading.value"
        :error="turnover.error.value"
        :empty="turnoverEmpty"
        empty-text="暂无站点数据"
        @retry="turnover.load"
      >
        <template #actions>
          <el-radio-group
            v-model="turnoverDays"
            size="small"
          >
            <el-radio-button
              v-for="days in DAYS_OPTIONS"
              :key="days"
              :value="days"
            >
              {{ days }} 天
            </el-radio-button>
          </el-radio-group>
        </template>
        <ChartPanel :option="turnoverChart" />
      </ChartCard>

      <ChartCard
        title="袋状态占比"
        :loading="overview.loading.value"
        :error="overview.error.value"
        :empty="pieEmpty"
        empty-text="暂无袋数据"
        @retry="overview.load"
      >
        <div
          class="sems-status"
          role="img"
          :aria-label="statusBarLabel"
        >
          <div
            class="sems-bar sems-status__bar"
            aria-hidden="true"
          >
            <span
              v-for="seg in barSegments"
              :key="seg.status"
              class="sems-bar__seg sems-status__seg"
              :style="{ flexGrow: seg.count, backgroundColor: `var(${seg.colorVar})` }"
            />
          </div>
          <ul class="sems-status__legend">
            <li
              v-for="seg in segments"
              :key="seg.status"
              class="sems-status__item"
              :class="{ 'is-zero': seg.count === 0 }"
              :title="`${seg.label} ${seg.count} 只（${seg.percentText}）`"
            >
              <span
                class="sems-status__dot"
                :style="{ backgroundColor: `var(${seg.colorVar})` }"
              />
              <span class="sems-status__name">{{ seg.label }}</span>
              <span class="sems-status__count sems-num">{{ seg.count }}</span>
            </li>
          </ul>
        </div>
        <ChartPanel
          class="sems-status__chart"
          :option="pieChart"
          :height="pieHeight"
        />
      </ChartCard>
    </div>
  </div>
</template>

<style scoped>
.sems-charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-charts > * {
  min-width: 0;
}

/* 袋状态分布条（看板时刻）：图例即下方环形图的图例，颜色与扇区一一对应 */
.sems-status {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-status__bar {
  height: 16px;
  background-color: var(--sems-bg-sunken);
}

.sems-status__seg {
  flex-basis: 0;
}

.sems-status__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px var(--sems-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-status__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.sems-status__item.is-zero {
  opacity: 0.55;
}

.sems-status__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: var(--sems-radius-full);
}

.sems-status__name {
  color: var(--sems-text-secondary);
}

.sems-status__count {
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-status__chart {
  margin-top: var(--sems-space-2);
}

/* 宽屏下 8 态排成整齐的两行四列；窄屏保持自然折行 */
@media (min-width: 1200px) {
  .sems-status__legend {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px var(--sems-space-2);
  }
}

@media (min-width: 768px) and (max-width: 1199px) {
  .sems-status__legend {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px var(--sems-space-2);
  }
}

@media (max-width: 767px) {
  /* 第 5 张 KPI（周转率）独占一行，避免 28px 数字在半宽卡片中被省略 */
  .sems-kpi-grid > :last-child {
    grid-column: 1 / -1;
  }

  .sems-charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
