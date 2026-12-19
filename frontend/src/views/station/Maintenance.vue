<script setup>
import { computed, reactive } from 'vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import MaintenanceActionDialog from '@/views/station/components/MaintenanceActionDialog.vue'
import { listMaintenanceRecords } from '@/api/maintenance'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { MAINTENANCE_RESULT, MAINTENANCE_STATUS, MAINTENANCE_TYPE, enumLabel, enumOptions } from '@/constants/enums'
import { normalizeBagCode } from '@/utils/bagCode'
import { formatDateTime } from '@/utils/format'
import { rangeParams } from '@/views/station/helpers'
import './station.css'

// PG-14 维修报废（FR-M4-07~FR-M4-10）：报修、修复完成、报废三个操作打开对话框；
// 下方记录列表按类型、状态、袋码、时间筛选。操作成功后刷新记录。
const { isMobile } = useBreakpoint()

const dialog = reactive({ open: false, seq: 0, action: 'repair', bagCode: '' })

function openDialog(action, bagCode = '') {
  dialog.seq += 1
  dialog.action = action
  dialog.bagCode = bagCode
  dialog.open = true
}

function closeDialog() {
  dialog.open = false
}

// 4006 时对话框内的"直接报废"：以同一袋码打开报废对话框
function switchToScrap(bagCode) {
  openDialog('scrap', normalizeBagCode(bagCode))
}

const TYPE_OPTIONS = enumOptions(MAINTENANCE_TYPE)
const STATUS_OPTIONS = enumOptions(MAINTENANCE_STATUS)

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
    return listMaintenanceRecords({ ...rest, ...rangeParams(range) }, { silent: true })
  },
  { defaultQuery: { type: '', status: '', bagCode: '', range: null }, immediate: true },
)

const rows = computed(() => records.value.map((row) => ({ ...row, rowKey: row.id })))

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'type', label: '类型', width: 96, slot: 'type' },
  { prop: 'description', label: '原因 / 描述', minWidth: 200, formatter: (row) => row.description || '—' },
  { prop: 'status', label: '状态', width: 96, slot: 'status' },
  { prop: 'result', label: '结果', width: 96, formatter: (row) => enumLabel(MAINTENANCE_RESULT, row.result) || '—' },
  { prop: 'createdAt', label: '登记时间', minWidth: 160, formatter: (row) => formatDateTime(row.createdAt) },
  { prop: 'closedAt', label: '关闭时间', minWidth: 160, formatter: (row) => formatDateTime(row.closedAt) },
  { prop: 'reporterId', label: '登记人', width: 100, formatter: (row) => `#${row.reporterId ?? '—'}` },
]

function onDone() {
  reload()
}

useWsEvent('STOCK_CHANGED', reload)
useWsEvent('ws:resync', reload)
</script>

<template>
  <div class="sems-page sems-maintenance">
    <PageHeader
      title="维修报废"
      subtitle="报修、修复完成与报废，记录可按类型、状态与时间筛选"
    >
      <el-button
        type="primary"
        @click="openDialog('repair')"
      >
        报修
      </el-button>
      <el-button @click="openDialog('done')">
        修复完成
      </el-button>
      <el-button
        type="danger"
        plain
        @click="openDialog('scrap')"
      >
        报废
      </el-button>
    </PageHeader>

    <section class="sems-card sems-station-filter-card">
      <el-form
        inline
        class="sems-station-filter"
        label-width="auto"
      >
        <el-form-item label="类型">
          <el-select
            v-model="query.type"
            placeholder="全部"
            clearable
            style="width: 120px"
          >
            <el-option
              v-for="option in TYPE_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 120px"
          >
            <el-option
              v-for="option in STATUS_OPTIONS"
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
        <el-form-item label="登记时间">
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
          <h2 class="sems-station-section-title sems-maintenance__title">
            维修报废记录
          </h2>
          <p class="sems-card__sub">
            共 {{ total }} 条记录，操作成功后与实时推送时自动刷新
          </p>
        </div>
      </div>

      <PageState
        :loading="loading"
        :error="errorMessage"
        :empty="!records.length"
        empty-text="暂无维修报废记录"
        empty-glyph="box"
        @retry="reload"
      >
        <ResponsiveTable
          :data="rows"
          :columns="columns"
          :loading="loading"
          row-key="rowKey"
          empty-text="暂无维修报废记录"
        >
          <template #bagCode="{ row }">
            <CodeText :value="row.bagCode || ''" />
          </template>
          <template #type="{ row }">
            <el-tag
              :type="row.type === 'SCRAP' ? 'info' : 'warning'"
              effect="light"
              size="small"
            >
              {{ enumLabel(MAINTENANCE_TYPE, row.type) }}
            </el-tag>
          </template>
          <template #status="{ row }">
            <el-tag
              :type="row.status === 'CLOSED' ? 'success' : 'warning'"
              effect="light"
              size="small"
            >
              {{ enumLabel(MAINTENANCE_STATUS, row.status) }}
            </el-tag>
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

    <MaintenanceActionDialog
      v-if="dialog.open"
      :key="dialog.seq"
      :action="dialog.action"
      :bag-code="dialog.bagCode"
      @close="closeDialog"
      @done="onDone"
      @switch-scrap="switchToScrap"
    />
  </div>
</template>

<style scoped>
.sems-maintenance__title {
  margin-bottom: 0;
}
</style>
