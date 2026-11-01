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
import { useAsyncData } from '@/views/platform/useAsyncData'
import { DAYS_OPTIONS } from '@/views/platform/platformRules'
import {
  pieTotal,
  readCssVar,
  statusPieOption,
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
  <div class="sems-page">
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
      <div class="sems-kpi">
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
        <ChartPanel :option="pieChart" />
      </ChartCard>
    </div>
  </div>
</template>

<style scoped>
.sems-kpi {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--sems-space-3);
}

.sems-charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-charts > * {
  min-width: 0;
}

@media (max-width: 1200px) {
  .sems-kpi {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .sems-kpi {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  /* 第 5 张（周转率）独占一行，避免 28px 数字在半宽卡片中被省略 */
  .sems-kpi > :last-child {
    grid-column: 1 / -1;
  }

  .sems-charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
