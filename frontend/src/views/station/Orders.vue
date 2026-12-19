<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import OrderDetailDrawer from '@/views/station/components/OrderDetailDrawer.vue'
import { listStations } from '@/api/station'
import { listOrders } from '@/api/order'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { ORDER_TYPE, enumLabel, enumOptions } from '@/constants/enums'
import { orderStatusOptions } from '@/constants/status'
import { normalizeBagCode } from '@/utils/bagCode'
import { formatDateTime } from '@/utils/format'
import { rangeParams } from '@/views/station/helpers'
import './station.css'

// PG-17 本站订单（FR-M5-03）：仅展示与本站相关的订单（后端强制站点范围）。
// 筛选状态、类型、逾期、时间范围（按取袋时间）；逾期是标记，不是状态（基线 4.2）。
const { isMobile } = useBreakpoint()
const TYPE_OPTIONS = enumOptions(ORDER_TYPE)

// 站点 id → 名称，用于取袋站点、还袋站点列
const stationNames = ref({})

async function loadStationNames() {
  try {
    const list = await listStations({ silent: true })
    const map = {}
    for (const station of list ?? []) map[station.id] = station.name
    stationNames.value = map
  } catch {
    // 站点名只是列展示，取不到时显示站点编号
    stationNames.value = {}
  }
}

const drawer = reactive({ open: false, orderNo: '' })

function openDetail(orderNo) {
  drawer.orderNo = orderNo
  drawer.open = true
}

function stationLabel(id) {
  if (id == null) return '—'
  return stationNames.value[id] ?? `站点 ${id}`
}

const {
  query,
  records,
  total,
  loading,
  errorMessage,
  pageNum,
  pageSize,
  reload,
  search,
  reset,
  changePageSize,
} = usePagedList(
  (params) => {
    const { range, ...rest } = params
    if (rest.orderNo) rest.orderNo = normalizeBagCode(rest.orderNo)
    if (rest.bagCode) rest.bagCode = normalizeBagCode(rest.bagCode)
    // 逾期筛选：选"仅逾期"时才传 overdue=true
    if (rest.overdue === 'true') rest.overdue = true
    else delete rest.overdue
    return listOrders({ ...rest, ...rangeParams(range) }, { silent: true })
  },
  {
    defaultQuery: { orderNo: '', bagCode: '', status: '', orderType: '', overdue: '', range: null },
    immediate: true,
  },
)

const rows = computed(() => records.value.map((row) => ({ ...row, rowKey: row.orderNo })))

const columns = [
  { prop: 'orderNo', label: '订单号', minWidth: 170, slot: 'orderNo', primary: true },
  { prop: 'status', label: '状态', minWidth: 150, slot: 'status' },
  { prop: 'orderType', label: '类型', width: 96, formatter: (row) => enumLabel(ORDER_TYPE, row.orderType) },
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode' },
  { prop: 'userId', label: '用户', width: 96, formatter: (row) => `#${row.userId ?? '—'}` },
  { prop: 'borrowStationId', label: '取袋站点', minWidth: 120, formatter: (row) => stationLabel(row.borrowStationId) },
  {
    prop: 'returnStationId',
    label: '还袋站点',
    minWidth: 120,
    formatter: (row) => (row.returnStationId == null ? '—' : stationLabel(row.returnStationId)),
  },
  { prop: 'borrowedAt', label: '取袋时间', minWidth: 160, formatter: (row) => formatDateTime(row.borrowedAt) },
]

useWsEvent('ORDER_CHANGED', reload)
useWsEvent('ws:resync', reload)
onMounted(loadStationNames)
</script>

<template>
  <div class="sems-page sems-orders">
    <PageHeader
      title="本站订单"
      subtitle="与本站相关的订单（取袋、还袋或回收站点为本站），只读查看"
    />

    <section class="sems-card sems-station-filter-card">
      <el-form
        inline
        class="sems-station-filter"
        label-width="auto"
      >
        <el-form-item label="订单号">
          <el-input
            v-model.trim="query.orderNo"
            placeholder="完整订单号"
            clearable
            style="width: 200px"
          />
        </el-form-item>
        <el-form-item label="袋码">
          <el-input
            v-model.trim="query.bagCode"
            placeholder="完整袋码"
            clearable
            style="width: 190px"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 130px"
          >
            <el-option
              v-for="option in orderStatusOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="类型">
          <el-select
            v-model="query.orderType"
            placeholder="全部"
            clearable
            style="width: 110px"
          >
            <el-option
              v-for="option in TYPE_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="逾期">
          <el-select
            v-model="query.overdue"
            placeholder="全部"
            style="width: 120px"
          >
            <el-option
              label="全部"
              value=""
            />
            <el-option
              label="仅逾期"
              value="true"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="取袋时间">
          <el-date-picker
            v-model="query.range"
            type="datetimerange"
            value-format="YYYY-MM-DD HH:mm:ss"
            start-placeholder="开始时间"
            end-placeholder="结束时间"
            range-separator="至"
            clearable
            style="width: 360px"
          />
        </el-form-item>
        <el-form-item>
          <el-button
            type="primary"
            @click="search"
          >
            查询
          </el-button>
          <el-button @click="reset">
            重置
          </el-button>
        </el-form-item>
      </el-form>
    </section>

    <section class="sems-card sems-station-content-card">
      <div class="sems-card__head">
        <div>
          <h2 class="sems-card__title">
            订单列表
          </h2>
          <p class="sems-card__sub">
            共 {{ total }} 单与本站相关的订单，逾期以单独标记显示
          </p>
        </div>
      </div>

      <PageState
        :loading="loading"
        :error="errorMessage"
        :empty="!records.length"
        empty-text="本站暂无符合条件的订单"
        empty-glyph="order"
        @retry="reload"
      >
        <ResponsiveTable
          :data="rows"
          :columns="columns"
          :loading="loading"
          row-key="rowKey"
          empty-text="本站暂无符合条件的订单"
        >
          <template #orderNo="{ row }">
            <el-button
              link
              type="primary"
              class="sems-orders__link"
              :aria-label="`查看订单 ${row.orderNo} 详情`"
              @click="openDetail(row.orderNo)"
            >
              <CodeText :value="row.orderNo" />
            </el-button>
          </template>
          <template #status="{ row }">
            <OrderStatusTag
              :status="row.status || ''"
              :overdue="row.overdueFlag === true"
            />
          </template>
          <template #bagCode="{ row }">
            <CodeText :value="row.bagCode || ''" />
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              :aria-label="`详情 ${row.orderNo}`"
              @click="openDetail(row.orderNo)"
            >
              详情
            </el-button>
          </template>
        </ResponsiveTable>
        <div class="sems-station-pager">
          <el-pagination
            v-model:current-page="pageNum"
            :page-size="pageSize"
            :total="total"
            :page-sizes="[10, 20, 50]"
            :layout="isMobile ? 'prev, pager, next' : 'total, sizes, prev, pager, next'"
            :size="isMobile ? 'small' : 'default'"
            background
            @current-change="reload"
            @size-change="changePageSize"
          />
        </div>
      </PageState>
    </section>

    <OrderDetailDrawer
      v-model="drawer.open"
      :order-no="drawer.orderNo"
      :station-names="stationNames"
    />
  </div>
</template>

<style scoped>
.sems-orders__link {
  max-width: 100%;
}

.sems-orders__link :deep(.sems-code-text) {
  max-width: 100%;
}
</style>
