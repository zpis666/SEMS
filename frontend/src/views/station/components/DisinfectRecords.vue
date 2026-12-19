<script setup>
import { computed } from 'vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listDisinfections } from '@/api/disinfect'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { DISINFECT_METHOD, DISINFECT_RESULT, enumLabel, enumOptions } from '@/constants/enums'
import { normalizeBagCode } from '@/utils/bagCode'
import { formatDateTime } from '@/utils/format'

// PG-13 消毒记录（FR-M4-06）：接口逐袋返回，每袋一行（批次号相同的为同一次登记）。
// 合格与不合格以结果列区分；筛选批次号、结果、方法。
const { isMobile } = useBreakpoint()

const METHOD_OPTIONS = enumOptions(DISINFECT_METHOD)
const RESULT_OPTIONS = enumOptions(DISINFECT_RESULT)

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
    const next = { ...params }
    if (next.bagCode) next.bagCode = normalizeBagCode(next.bagCode)
    return listDisinfections(next, { silent: true })
  },
  { defaultQuery: { batchNo: '', result: '', method: '', bagCode: '' }, immediate: true },
)

const rows = computed(() =>
  records.value.map((row, index) => ({ ...row, rowKey: `${row.id ?? index}-${row.bagCode}` })),
)

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'batchNo', label: '批次号', minWidth: 170, slot: 'batchNo' },
  { prop: 'method', label: '方法', width: 110, formatter: (row) => enumLabel(DISINFECT_METHOD, row.method) },
  { prop: 'result', label: '结果', width: 96, slot: 'result' },
  { prop: 'defectDesc', label: '缺陷说明', minWidth: 180, formatter: (row) => row.defectDesc || '—' },
  {
    prop: 'disinfectedAt',
    label: '消毒时间',
    minWidth: 160,
    formatter: (row) => formatDateTime(row.disinfectedAt),
  },
  { prop: 'operatorId', label: '操作人', width: 110, formatter: (row) => `#${row.operatorId ?? '—'}` },
]

// 站内消毒完成后刷新记录
useWsEvent('STOCK_CHANGED', reload)
useWsEvent('ws:resync', reload)
</script>

<template>
  <div class="sems-disinfect-records">
    <el-form
      inline
      class="sems-station-filter"
      label-width="auto"
    >
      <el-form-item label="批次号">
        <el-input
          v-model.trim="query.batchNo"
          placeholder="批次号"
          clearable
          style="width: 200px"
        />
      </el-form-item>
      <el-form-item label="结果">
        <el-select
          v-model="query.result"
          placeholder="全部"
          clearable
          style="width: 120px"
        >
          <el-option
            v-for="option in RESULT_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="方法">
        <el-select
          v-model="query.method"
          placeholder="全部"
          clearable
          style="width: 140px"
        >
          <el-option
            v-for="option in METHOD_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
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
      empty-text="暂无消毒记录"
      empty-glyph="search"
      @retry="reload"
    >
      <ResponsiveTable
        :data="rows"
        :columns="columns"
        :loading="loading"
        row-key="rowKey"
        empty-text="暂无消毒记录"
      >
        <template #bagCode="{ row }">
          <CodeText :value="row.bagCode" />
        </template>
        <template #batchNo="{ row }">
          <CodeText :value="row.batchNo" />
        </template>
        <template #result="{ row }">
          <el-tag
            :type="row.result === 'PASS' ? 'success' : 'danger'"
            effect="light"
            size="small"
          >
            {{ enumLabel(DISINFECT_RESULT, row.result) }}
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
  </div>
</template>

<style scoped>
.sems-disinfect-records {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}
</style>
