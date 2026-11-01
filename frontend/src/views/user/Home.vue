<script setup>
import { computed, onMounted, ref } from 'vue'
import PageState from '@/components/PageState.vue'
import { listMyOrders } from '@/api/order'
import { listStations } from '@/api/station'
import { useWsEvent } from '@/utils/useWsEvent'
import { FALLBACK_TEXT } from '@/constants/errors'
import { MAX_HOLDING } from '@/constants/limits'
import OrderCard from './components/OrderCard.vue'
import StationCard from './components/StationCard.vue'
import {
  HOME_ORDER_LIMIT,
  IN_PROGRESS_STATUSES,
  ORDER_PAGE_SIZE,
  sortByBorrowedAt,
  stationLabel,
  stationNameMap,
} from './userView'

// PG-05 首页（FR-M2-01、FR-M5-01、FR-M5-06）：在持卡 → 进行中订单 → 附近站点（可用库存）。
// 在持数来自 /orders/mine 的 holdingCount（基线 4.2 额度口径）；进行中订单按状态分别请求后合并。
const holdingCount = ref(null)
const inProgress = ref([])
const ordersLoading = ref(false)
const ordersError = ref('')
let ordersSeq = 0

const stations = ref([])
const stationsLoading = ref(false)
const stationsError = ref('')
let stationsSeq = 0

const stationNames = computed(() => stationNameMap(stations.value))

const holdingPercent = computed(() => {
  if (holdingCount.value == null) return 0
  return Math.min(100, (holdingCount.value / MAX_HOLDING) * 100)
})

const holdingHint = computed(() => {
  if (holdingCount.value == null) return ''
  if (holdingCount.value >= MAX_HOLDING) return '已达上限，请先归还'
  return `还可取 ${MAX_HOLDING - holdingCount.value} 只`
})

async function loadOrders() {
  const current = ++ordersSeq
  ordersLoading.value = true
  ordersError.value = ''
  try {
    const pages = await Promise.all(
      IN_PROGRESS_STATUSES.map((status) =>
        listMyOrders({ status, pageNum: 1, pageSize: ORDER_PAGE_SIZE }, { silent: true }),
      ),
    )
    if (current !== ordersSeq) return
    // holdingCount 与查询状态无关，取任一页即可
    holdingCount.value = pages[0]?.holdingCount ?? 0
    inProgress.value = sortByBorrowedAt(pages.flatMap((page) => page?.records ?? [])).slice(0, HOME_ORDER_LIMIT)
  } catch (err) {
    if (current === ordersSeq) ordersError.value = err?.message || FALLBACK_TEXT
  } finally {
    if (current === ordersSeq) ordersLoading.value = false
  }
}

async function loadStations() {
  const current = ++stationsSeq
  stationsLoading.value = true
  stationsError.value = ''
  try {
    const list = await listStations({ silent: true })
    if (current !== stationsSeq) return
    stations.value = list ?? []
  } catch (err) {
    if (current === stationsSeq) stationsError.value = err?.message || FALLBACK_TEXT
  } finally {
    if (current === stationsSeq) stationsLoading.value = false
  }
}

function reloadAll() {
  loadOrders()
  loadStations()
}

// 实时刷新（SDS 10.6.1）：库存变化重拉站点，订单变化重拉进行中订单，重连后全部重拉
useWsEvent('STOCK_CHANGED', loadStations)
useWsEvent('ORDER_CHANGED', loadOrders)
useWsEvent('ws:resync', reloadAll)

onMounted(reloadAll)
</script>

<template>
  <div class="sems-home">
    <section class="sems-holding">
      <div class="sems-holding__top">
        <h2 class="sems-holding__title">
          在持袋数
        </h2>
        <router-link
          class="sems-holding__link"
          to="/m/orders"
        >
          全部订单 ›
        </router-link>
      </div>
      <div class="sems-holding__count">
        <span class="sems-holding__num sems-num">{{ holdingCount ?? '—' }}</span>
        <span class="sems-holding__max sems-num">/ {{ MAX_HOLDING }}</span>
      </div>
      <div
        class="sems-holding__bar"
        aria-hidden="true"
      >
        <span
          class="sems-holding__fill"
          :style="{ width: `${holdingPercent}%` }"
        />
      </div>
      <p class="sems-holding__hint">
        {{ holdingHint }}
      </p>
      <router-link
        class="sems-holding__scan"
        to="/m/scan"
      >
        扫码取袋
      </router-link>
    </section>

    <section
      v-if="ordersError || inProgress.length"
      class="sems-section"
    >
      <h2 class="sems-section__title">
        进行中订单
      </h2>
      <PageState
        :error="ordersError"
        :loading="ordersLoading"
        :empty="false"
        @retry="loadOrders"
      >
        <OrderCard
          v-for="order in inProgress"
          :key="order.orderNo"
          :order="order"
          :station-label="stationLabel(stationNames, order.borrowStationId)"
        />
      </PageState>
    </section>

    <section class="sems-section">
      <h2 class="sems-section__title">
        附近站点
      </h2>
      <PageState
        :error="stationsError"
        :loading="stationsLoading"
        :empty="!stations.length"
        empty-text="暂无可用站点"
        @retry="loadStations"
      >
        <StationCard
          v-for="station in stations"
          :key="station.id"
          :station="station"
        />
      </PageState>
    </section>
  </div>
</template>

<style scoped>
.sems-home {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

/* 在持卡：首页唯一大面积主色块（视觉规范第 4 节） */
.sems-holding {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  background-color: var(--sems-color-primary);
  color: var(--sems-bg-card);
  box-shadow: var(--sems-shadow-card);
}

.sems-holding__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-holding__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.sems-holding__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: 13px;
  color: var(--sems-bg-card);
  text-decoration: underline;
}

.sems-holding__count {
  display: flex;
  align-items: baseline;
  gap: var(--sems-space-1);
}

.sems-holding__num {
  font-size: 32px;
  font-weight: 600;
  line-height: 1.2;
}

.sems-holding__max {
  font-size: 16px;
  opacity: 0.85;
}

/* 细进度条：轨道与填充都只用令牌，轨道为白色的半透明混合 */
.sems-holding__bar {
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background-color: color-mix(in srgb, var(--sems-bg-card) 30%, transparent);
}

.sems-holding__fill {
  display: block;
  height: 100%;
  border-radius: 3px;
  background-color: var(--sems-bg-card);
}

.sems-holding__hint {
  margin: 0;
  font-size: 13px;
  min-height: 20px;
}

.sems-holding__scan {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 44px;
  margin-top: var(--sems-space-1);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
  color: var(--sems-color-primary);
  font-weight: 600;
  text-decoration: none;
}

.sems-holding__scan:focus-visible,
.sems-holding__link:focus-visible {
  outline: 2px solid var(--sems-bg-card);
  outline-offset: 2px;
}

.sems-section {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-section__title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}
</style>
