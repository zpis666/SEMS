<script setup>
import { computed, reactive } from 'vue'
import BagDetailDrawer from '@/views/station/components/BagDetailDrawer.vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listBags } from '@/api/bag'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { BAG_SPEC, enumOptions } from '@/constants/enums'
import { bagStatusOptions } from '@/constants/status'
import { normalizeBagCode } from '@/utils/bagCode'
import { formatDateTime } from '@/utils/format'
import './station.css'

// PG-16 本站袋台账（FR-M4-03）：筛选状态、规格、批次号、袋码；表格/卡片展示；
// 点袋码或"详情"打开抽屉（二维码与流转追溯）。ResponsiveTable 不支持行点击，故以袋码按钮与详情按钮入口。
const { isMobile } = useBreakpoint()
const SPEC_OPTIONS = enumOptions(BAG_SPEC)

const drawer = reactive({ open: false, bagCode: '' })

function openDetail(bagCode) {
  drawer.bagCode = bagCode
  drawer.open = true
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
    const next = { ...params, orderBy: 'createdAt,desc' }
    if (next.bagCode) next.bagCode = normalizeBagCode(next.bagCode)
    return listBags(next, { silent: true })
  },
  { defaultQuery: { status: '', spec: '', batchNo: '', bagCode: '' }, immediate: true },
)

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'spec', label: '规格', width: 80, formatter: (row) => row.spec || '—' },
  { prop: 'status', label: '状态', width: 120, slot: 'status' },
  { prop: 'useCount', label: '复用次数', width: 110, formatter: (row) => `${row.useCount ?? '—'} / ${row.maxUseCount ?? '—'}` },
  { prop: 'batchNo', label: '批次号', minWidth: 160, slot: 'batchNo' },
  { prop: 'createdAt', label: '建档时间', minWidth: 160, formatter: (row) => formatDateTime(row.createdAt) },
]

const rows = computed(() => records.value.map((row) => ({ ...row, rowKey: row.id ?? row.bagCode })))

useWsEvent('STOCK_CHANGED', reload)
useWsEvent('ws:resync', reload)
</script>

<template>
  <div class="sems-page sems-bags">
    <PageHeader
      title="本站袋台账"
      subtitle="本站全部快递袋，按状态、规格、批次与袋码筛选"
    />

    <section class="sems-card sems-station-filter-card">
      <el-form
        inline
        class="sems-station-filter"
        label-width="auto"
      >
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 140px"
          >
            <el-option
              v-for="option in bagStatusOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="规格">
          <el-select
            v-model="query.spec"
            placeholder="全部"
            clearable
            style="width: 110px"
          >
            <el-option
              v-for="option in SPEC_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="批次号">
          <el-input
            v-model.trim="query.batchNo"
            placeholder="批次号"
            clearable
            style="width: 180px"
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
            袋台账
          </h2>
          <p class="sems-card__sub">
            共 {{ total }} 只符合条件的袋，按建档时间倒序
          </p>
        </div>
      </div>

      <PageState
        :loading="loading"
        :error="errorMessage"
        :empty="!records.length"
        empty-text="本站暂无符合条件的快递袋"
        empty-glyph="bag"
        @retry="reload"
      >
        <ResponsiveTable
          :data="rows"
          :columns="columns"
          :loading="loading"
          row-key="rowKey"
          empty-text="本站暂无符合条件的快递袋"
        >
          <template #bagCode="{ row }">
            <el-button
              link
              type="primary"
              class="sems-bags__code"
              :aria-label="`查看袋码 ${row.bagCode} 详情`"
              @click="openDetail(row.bagCode)"
            >
              <CodeText :value="row.bagCode" />
            </el-button>
          </template>
          <template #status="{ row }">
            <BagStatusTag :status="row.status || ''" />
          </template>
          <template #batchNo="{ row }">
            <CodeText :value="row.batchNo || ''" />
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              :aria-label="`详情 ${row.bagCode}`"
              @click="openDetail(row.bagCode)"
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

    <BagDetailDrawer
      v-model="drawer.open"
      :bag-code="drawer.bagCode"
    />
  </div>
</template>

<style scoped>
.sems-bags__code {
  max-width: 100%;
}

.sems-bags__code :deep(.sems-code-text) {
  max-width: 100%;
}
</style>
