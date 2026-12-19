<script setup>
import { onMounted, ref } from 'vue'
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listOrders } from '@/api/order'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { ORDER_TYPE, enumLabel, enumOptions } from '@/constants/enums'
import { orderStatusOptions } from '@/constants/status'
import { formatDateTime } from '@/utils/format'
import { isHoldingOrder, lostConfirmWait, rangeToQuery } from '@/views/platform/platformRules'
import { usePlatformStations } from '@/views/platform/usePlatformStations'
import FilterCard from '@/views/platform/components/FilterCard.vue'
import ListCard from '@/views/platform/components/ListCard.vue'
import OrderDetailDrawer from '@/views/platform/components/OrderDetailDrawer.vue'
import OrderLostDialog from '@/views/platform/components/OrderLostDialog.vue'
import PagerBar from '@/views/platform/components/PagerBar.vue'

// PG-22 订单管理（UC-P-04、FR-M5-02~FR-M5-05）
// "确认遗失"只对在持订单显示；按基线 C-04 用取袋时间在前端计算可用时间（未满禁用并提示），后端仍做最终校验。
const stations = usePlatformStations()
const list = usePagedList((params) => listOrders(params, { silent: true }), { immediate: true })

const orderTypeOptions = enumOptions(ORDER_TYPE)
const range = ref(null)
const detailOpen = ref(false)
const detailNo = ref('')
const lostOpen = ref(false)
const lostTarget = ref(null)

const columns = [
  { prop: 'orderNo', label: '订单号', minWidth: 170, slot: 'orderNo', primary: true },
  { prop: 'orderType', label: '类型', width: 90, formatter: (row) => enumLabel(ORDER_TYPE, row.orderType) },
  { prop: 'status', label: '状态', minWidth: 170, slot: 'status' },
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bag' },
  {
    prop: 'borrowStationId',
    label: '取袋站点',
    minWidth: 120,
    formatter: (row) => stations.nameOf(row.borrowStationId),
  },
  { prop: 'borrowedAt', label: '取袋时间', width: 170, formatter: (row) => formatDateTime(row.borrowedAt) },
]

function onPage(page) {
  list.pageNum.value = page
  list.reload()
}

// 时间范围写入查询参数后再查询（ISO 本地时间，后端 OrderQuery 按 borrowed_at 过滤）
function search() {
  Object.assign(list.query, rangeToQuery(range.value, 'T'))
  list.search()
}

function resetFilters() {
  range.value = null
  list.reset()
}

// 逾期快速入口（SRS PG-22）：只看逾期订单
function onlyOverdue() {
  list.query.overdue = true
  search()
}

function openDetail(row) {
  detailNo.value = row.orderNo
  detailOpen.value = true
}

function openLost(row) {
  lostTarget.value = row
  lostOpen.value = true
}

onMounted(() => stations.load())
useWsEvent('ws:resync', () => {
  stations.load()
  list.reload()
})
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="订单管理"
      subtitle="按状态、类型、逾期、站点与时间查询订单；在持订单可确认遗失"
    />

    <FilterCard>
      <el-form-item label="状态">
        <el-select
          :model-value="list.query.status"
          clearable
          placeholder="全部状态"
          @update:model-value="(value) => (list.query.status = value)"
        >
          <el-option
            v-for="opt in orderStatusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="类型">
        <el-select
          :model-value="list.query.orderType"
          clearable
          placeholder="全部类型"
          @update:model-value="(value) => (list.query.orderType = value)"
        >
          <el-option
            v-for="opt in orderTypeOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="逾期">
        <el-select
          :model-value="list.query.overdue === true ? 'yes' : ''"
          placeholder="全部"
          @update:model-value="(value) => (list.query.overdue = value === 'yes' ? true : undefined)"
        >
          <el-option
            label="全部"
            value=""
          />
          <el-option
            label="仅逾期"
            value="yes"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="站点">
        <el-select
          :model-value="list.query.stationId"
          clearable
          filterable
          placeholder="全部站点"
          @update:model-value="(value) => (list.query.stationId = value)"
        >
          <el-option
            v-for="station in stations.stations.value"
            :key="station.id"
            :label="station.name"
            :value="station.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="取袋时间">
        <el-date-picker
          v-model="range"
          type="datetimerange"
          range-separator="至"
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          clearable
        />
      </el-form-item>
      <template #actions>
        <el-button @click="search">
          查询
        </el-button>
        <el-button
          link
          type="warning"
          @click="onlyOverdue"
        >
          只看逾期
        </el-button>
        <el-button
          link
          type="primary"
          @click="resetFilters"
        >
          重置
        </el-button>
      </template>
    </FilterCard>

    <ListCard
      title="订单列表"
      :subtitle="`共 ${list.total.value} 条订单`"
    >
      <PageState
        :loading="list.loading.value"
        :error="list.errorMessage.value"
        :empty="list.records.value.length === 0"
        empty-text="没有符合条件的订单"
        empty-glyph="order"
        @retry="list.reload"
      >
        <ResponsiveTable
          :data="list.records.value"
          :columns="columns"
          row-key="orderNo"
          empty-text="没有符合条件的订单"
          :action-width="190"
        >
          <template #orderNo="{ row }">
            <CodeText
              class="sems-key"
              :value="row.orderNo"
            />
          </template>
          <template #status="{ row }">
            <OrderStatusTag
              :status="row.status"
              :overdue="row.overdueFlag === true"
            />
          </template>
          <template #bag="{ row }">
            <CodeText :value="row.bagCode" />
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              @click="openDetail(row)"
            >
              详情
            </el-button>
            <template v-if="isHoldingOrder(row.status)">
              <el-tooltip
                :disabled="lostConfirmWait(row.borrowedAt).ready"
                :content="`${lostConfirmWait(row.borrowedAt).days} 天后可确认遗失`"
                placement="top"
              >
                <span class="sems-action-gate">
                  <el-button
                    link
                    type="danger"
                    :disabled="!lostConfirmWait(row.borrowedAt).ready"
                    @click="openLost(row)"
                  >
                    确认遗失
                  </el-button>
                </span>
              </el-tooltip>
            </template>
          </template>
        </ResponsiveTable>
      </PageState>
      <template #footer>
        <PagerBar
          :page="list.pageNum.value"
          :size="list.pageSize.value"
          :total="list.total.value"
          @update:page="onPage"
          @update:size="list.changePageSize"
        />
      </template>
    </ListCard>

    <OrderDetailDrawer
      v-model="detailOpen"
      :order-no="detailNo"
    />

    <OrderLostDialog
      v-model="lostOpen"
      :order-no="lostTarget?.orderNo ?? ''"
      :bag-code="lostTarget?.bagCode ?? ''"
      @done="list.reload"
    />
  </div>
</template>

<style scoped>
.sems-action-gate {
  display: inline-flex;
}
</style>
