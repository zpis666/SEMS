<script setup>
import { computed } from 'vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listStockRecords } from '@/api/stockRecord'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { BAG_EVENT, ROLE, STOCK_DIRECTION, bagEventLabel, enumLabel, enumOptions } from '@/constants/enums'
import { normalizeBagCode } from '@/utils/bagCode'
import { formatDateTime } from '@/utils/format'
import { bagStatusLabel, rangeParams, stockDirectionType } from '@/views/station/helpers'

// PG-11 页签 4：出入库流水（FR-M3-08）。数据来自流转日志中方向不为 NONE 的记录，
// 方向、事件、时间范围筛选；时间范围在请求时转为 ISO 形式，与 DTO 的 LocalDateTime 一致。
const { isMobile } = useBreakpoint()

const DIRECTION_OPTIONS = enumOptions(STOCK_DIRECTION).filter((option) => option.value !== 'NONE')
const EVENT_OPTIONS = enumOptions(BAG_EVENT)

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
    if (rest.bagCode) rest.bagCode = normalizeBagCode(rest.bagCode)
    return listStockRecords({ ...rest, ...rangeParams(range) }, { silent: true })
  },
  { defaultQuery: { direction: '', event: '', bagCode: '', range: null }, immediate: true },
)

// 流水没有主键，表格行键用时间与袋码拼接加序号
const rows = computed(() =>
  records.value.map((row, index) => ({ ...row, rowKey: `${row.createdAt}-${row.bagCode}-${row.event}-${index}` })),
)

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'createdAt', label: '时间', minWidth: 160, formatter: (row) => formatDateTime(row.createdAt) },
  { prop: 'event', label: '事件', minWidth: 110, formatter: (row) => bagEventLabel(row.event, row.fromStatus) },
  { prop: 'direction', label: '方向', width: 90, slot: 'direction' },
  {
    prop: 'statusChange',
    label: '状态变化',
    minWidth: 180,
    formatter: (row) => `${bagStatusLabel(row.fromStatus)} → ${bagStatusLabel(row.toStatus)}`,
  },
  { prop: 'refNo', label: '关联单号', minWidth: 160, slot: 'refNo' },
  {
    prop: 'operatorRole',
    label: '操作人',
    minWidth: 150,
    formatter: (row) => `${enumLabel(ROLE, row.operatorRole)} #${row.operatorId ?? '—'}`,
  },
]

// 站点内实时变化（入库、回收、调拨等）后刷新流水
useWsEvent('STOCK_CHANGED', reload)
useWsEvent('ws:resync', reload)
</script>

<template>
  <div class="sems-stock-records">
    <div class="sems-card__head">
      <div>
        <h2 class="sems-card__title">
          出入库流水
        </h2>
        <p class="sems-card__sub">
          共 {{ total }} 条记录，按方向、事件、袋码与时间筛选
        </p>
      </div>
    </div>

    <el-form
      inline
      class="sems-station-filter"
      label-width="auto"
    >
      <el-form-item label="方向">
        <el-select
          v-model="query.direction"
          placeholder="全部"
          clearable
          style="width: 120px"
        >
          <el-option
            v-for="option in DIRECTION_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="事件">
        <el-select
          v-model="query.event"
          placeholder="全部"
          clearable
          filterable
          style="width: 170px"
        >
          <el-option
            v-for="option in EVENT_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="袋码">
        <el-input
          v-model.trim="query.bagCode"
          placeholder="完整袋码"
          clearable
          style="width: 190px"
        />
      </el-form-item>
      <el-form-item label="时间">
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

    <PageState
      :loading="loading"
      :error="errorMessage"
      :empty="!records.length"
      empty-text="没有符合条件的出入库流水"
      empty-glyph="search"
      @retry="reload"
    >
      <ResponsiveTable
        :data="rows"
        :columns="columns"
        :loading="loading"
        row-key="rowKey"
        empty-text="没有符合条件的出入库流水"
      >
        <template #bagCode="{ row }">
          <CodeText :value="row.bagCode" />
        </template>
        <template #direction="{ row }">
          <el-tag
            :type="stockDirectionType(row.direction)"
            effect="light"
            size="small"
          >
            {{ enumLabel(STOCK_DIRECTION, row.direction) }}
          </el-tag>
        </template>
        <template #refNo="{ row }">
          <CodeText :value="row.refNo || ''" />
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
  </div>
</template>

<style scoped>
.sems-stock-records {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}
</style>
