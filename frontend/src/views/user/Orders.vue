<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { listMyOrders } from '@/api/order'
import { listStations } from '@/api/station'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { useGsap } from '@/utils/useGsap'
import { createIndicator } from '@/utils/motion'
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
const root = ref(null)
const tabsRef = ref(null)
const indicatorRef = ref(null)
const stations = ref([])

const { runOr } = useGsap(root)

// 分页与三态由 usePagedList 统一处理（SDS 10.4）；请求静默，错误由 PageState 内联展示并可重试
const { query, pageNum, pageSize, records, total, loading, errorMessage, reload, search } = usePagedList(
  (params) => listMyOrders(params, { silent: true }),
  { defaultQuery: { status: status.value }, pageSize: ORDER_PAGE_SIZE },
)

const stationNames = computed(() => stationNameMap(stations.value))
const currentLabel = computed(() => ORDER_STATUS[status.value]?.label ?? '')
const canScan = computed(() => status.value === 'PENDING_USE' || status.value === 'IN_USE')

// 页签指示条：只动 x 与 scaleX（视觉规范第 9.4 节）。首帧与尺寸变化直接就位，
// 切页签时补间滑动；减弱动态效果下 runOr 的 still 分支直接就位。
let indicator = null

function indicatorApi() {
  if (!indicatorRef.value) return null
  if (!indicator) indicator = createIndicator(indicatorRef.value)
  return indicator
}

function activeTabEl() {
  return tabsRef.value?.querySelector('.sems-orders__tab.is-active') ?? null
}

function syncIndicator(animate) {
  const api = indicatorApi()
  const tab = activeTabEl()
  if (!api || !tab) return
  if (animate) api.move(tab, { duration: 0.4 })
  else api.place(tab)
}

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
  const active = activeTabEl()
  active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function onResize() {
  syncIndicator(false)
}

watch(status, async (value) => {
  query.status = value
  pageNum.value = 1
  search()
  await nextTick()
  scrollActiveTabIntoView()
  runOr(
    () => syncIndicator(true),
    () => syncIndicator(false),
  )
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
  nextTick(() => {
    syncIndicator(false)
    scrollActiveTabIntoView()
  })
  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div
    ref="root"
    class="sems-orders"
  >
    <div
      ref="tabsRef"
      class="sems-tabs sems-orders__tabs"
      role="tablist"
      aria-label="订单状态"
    >
      <button
        v-for="tab in TABS"
        :key="tab.value"
        type="button"
        role="tab"
        class="sems-tab sems-orders__tab"
        :class="{ 'is-active': tab.value === status }"
        :aria-selected="tab.value === status ? 'true' : 'false'"
        :data-status="tab.value"
        @click="selectTab(tab.value)"
      >
        {{ tab.label }}
      </button>
      <span
        ref="indicatorRef"
        class="sems-tabs__indicator sems-orders__indicator"
        aria-hidden="true"
      />
    </div>

    <PageState
      :loading="loading"
      :error="errorMessage"
      :empty="!records.length"
      empty-glyph="order"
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
  border-radius: var(--sems-radius-lg);
  gap: 0;
  padding: 0 var(--sems-space-2) 1px;
}

.sems-orders__tab {
  padding: 0 var(--sems-space-3);
}

.sems-orders__indicator {
  bottom: 0;
}

.sems-orders__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}

.sems-orders__list > li {
  min-width: 0;
}

.sems-orders__pager {
  display: flex;
  justify-content: center;
  padding-top: var(--sems-space-3);
  min-width: 0;
}

/* 共享 EmptyGlyph 的根样式（width/height: 100%）会盖过 patterns 的 72px，这里限定空态小图尺寸 */
.sems-orders :deep(.sems-empty__glyph) {
  width: 72px;
  height: 72px;
}
</style>
