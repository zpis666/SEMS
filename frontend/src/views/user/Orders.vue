<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { listMyOrders } from '@/api/order'
import { listStations } from '@/api/station'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { ORDER_STATUS, orderStatusOptions } from '@/constants/status'
import OrderCard from './components/OrderCard.vue'
import { ORDER_PAGE_SIZE, stationLabel, stationNameMap } from './userView'

// PG-07 我的订单（FR-M5-01、FR-M5-06）：六个订单状态页签（基线 4.2），每个页签直接调用
// /orders/mine?status= 做单状态分页。当前页签同步到地址栏 ?status=，刷新与返回时保持不变。
const DEFAULT_STATUS = 'PENDING_USE'
// 页签顺序与名称只取 constants/status.js（UI-04）
const TABS = orderStatusOptions

const route = useRoute()
const router = useRouter()

function statusFromRoute() {
  const value = route.query.status
  return typeof value === 'string' && Object.hasOwn(ORDER_STATUS, value) ? value : DEFAULT_STATUS
}

const status = computed(statusFromRoute)
const tabsRef = ref(null)
const stations = ref([])

// 分页与三态由 usePagedList 统一处理（SDS 10.4）；请求静默，错误由 PageState 内联展示并可重试
const { query, pageNum, pageSize, records, total, loading, errorMessage, reload, search } = usePagedList(
  (params) => listMyOrders(params, { silent: true }),
  { defaultQuery: { status: status.value }, pageSize: ORDER_PAGE_SIZE },
)

const stationNames = computed(() => stationNameMap(stations.value))
const currentLabel = computed(() => ORDER_STATUS[status.value]?.label ?? '')
const canScan = computed(() => status.value === 'PENDING_USE' || status.value === 'IN_USE')

// 点击页签：只改地址栏，由 watch(status) 重新查询，保证地址栏与页面状态一致
function selectTab(value) {
  if (value === status.value) return
  router.replace({ path: '/m/orders', query: { status: value } })
}

function onPageChange(page) {
  pageNum.value = page
  reload()
}

function goScan() {
  router.push({ path: '/m/scan' })
}

// 小屏下让当前页签滚入可见区域（只滚动页签条，不带动页面）
function scrollActiveTabIntoView() {
  const active = tabsRef.value?.querySelector('.is-active')
  active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

watch(status, async (value) => {
  query.status = value
  pageNum.value = 1
  search()
  await nextTick()
  scrollActiveTabIntoView()
})

async function loadStations() {
  try {
    stations.value = (await listStations({ silent: true })) ?? []
  } catch {
    // 站点名称只是展示补充：失败时显示站点编号
  }
}

useWsEvent('ORDER_CHANGED', reload)
useWsEvent('ws:resync', reload)

onMounted(() => {
  // 地址栏缺少或带了非法 status 时，补成当前页签
  if (route.query.status !== status.value) {
    router.replace({ path: '/m/orders', query: { status: status.value } })
  }
  search()
  loadStations()
  nextTick(scrollActiveTabIntoView)
})
</script>

<template>
  <div class="sems-orders">
    <div
      ref="tabsRef"
      class="sems-orders__tabs"
      role="tablist"
      aria-label="订单状态"
    >
      <button
        v-for="tab in TABS"
        :key="tab.value"
        type="button"
        role="tab"
        class="sems-orders__tab"
        :class="{ 'is-active': tab.value === status }"
        :aria-selected="tab.value === status ? 'true' : 'false'"
        :data-status="tab.value"
        @click="selectTab(tab.value)"
      >
        {{ tab.label }}
      </button>
    </div>

    <PageState
      :loading="loading"
      :error="errorMessage"
      :empty="!records.length"
      :empty-text="`暂无${currentLabel}的订单`"
      :empty-action="canScan ? '去扫码取袋' : ''"
      @retry="reload"
      @empty-action="goScan"
    >
      <ul class="sems-orders__list">
        <li
          v-for="order in records"
          :key="order.orderNo"
        >
          <OrderCard
            :order="order"
            :station-label="stationLabel(stationNames, order.borrowStationId)"
          />
        </li>
      </ul>
      <div
        v-if="total > pageSize"
        class="sems-orders__pager"
      >
        <el-pagination
          :current-page="pageNum"
          :page-size="pageSize"
          :total="total"
          layout="prev, pager, next"
          size="small"
          background
          @current-change="onPageChange"
        />
      </div>
    </PageState>
  </div>
</template>

<style scoped>
.sems-orders {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

/* 页签条：六个状态在手机宽度下横向滑动，容器内滚动，不撑开页面（F2-00 第 6 条） */
.sems-orders__tabs {
  display: flex;
  gap: var(--sems-space-1);
  min-width: 0;
  max-width: 100%;
  padding: 0 var(--sems-space-2);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  border-radius: var(--sems-radius-lg);
  background-color: var(--sems-bg-card);
  box-shadow: var(--sems-shadow-card);
}

.sems-orders__tabs::-webkit-scrollbar {
  display: none;
}

.sems-orders__tab {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 var(--sems-space-3);
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  color: var(--sems-text-secondary);
  cursor: pointer;
}

.sems-orders__tab.is-active {
  border-bottom-color: var(--sems-color-primary);
  font-weight: 600;
  color: var(--sems-color-primary);
}

.sems-orders__tab:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: -2px;
}

.sems-orders__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sems-orders__pager {
  display: flex;
  justify-content: center;
  padding-top: var(--sems-space-2);
  min-width: 0;
}
</style>
