<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { cancelAllocation, listAllocations } from '@/api/allocation'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { ALLOCATION_STATUS, enumLabel, enumOptions } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'
import {
  ALLOCATION_STATUS_TYPE,
  canCancelAllocation,
  canMarkAllocationLost,
} from '@/views/platform/platformRules'
import { usePlatformStations } from '@/views/platform/usePlatformStations'
import AllocationDetailDrawer from '@/views/platform/components/AllocationDetailDrawer.vue'
import AllocationFormDialog from '@/views/platform/components/AllocationFormDialog.vue'
import AllocationLostDialog from '@/views/platform/components/AllocationLostDialog.vue'
import FilterCard from '@/views/platform/components/FilterCard.vue'
import ListCard from '@/views/platform/components/ListCard.vue'
import PagerBar from '@/views/platform/components/PagerBar.vue'

// PG-23 调拨管理（UC-P-03、UC-P-04、FR-M3-09、FR-M3-10、FR-M3-13）
// 取消仅 CREATED 且无出库明细（否则 4008）；在途遗失只对在途调拨单开放，时限 C-05 由明细的出库时间在弹窗内判断。
const stations = usePlatformStations()
const list = usePagedList((params) => listAllocations(params, { silent: true }), { immediate: true })

const statusOptions = enumOptions(ALLOCATION_STATUS)
const createOpen = ref(false)
const detailOpen = ref(false)
const detailId = ref(null)
const lostOpen = ref(false)
const lostTarget = ref(null)

const columns = [
  { prop: 'allocationNo', label: '单号', minWidth: 160, slot: 'no', primary: true },
  {
    prop: 'route',
    label: '源站 → 目标站',
    minWidth: 170,
    formatter: (row) => `${stations.nameOf(row.fromStationId)} → ${stations.nameOf(row.toStationId)}`,
  },
  { prop: 'plannedCount', label: '计划', width: 68 },
  { prop: 'shippedCount', label: '已出库', width: 80, formatter: (row) => row.shippedCount ?? 0 },
  { prop: 'receivedCount', label: '已核收', width: 80, formatter: (row) => row.receivedCount ?? 0 },
  { prop: 'status', label: '状态', width: 96, slot: 'status' },
  { prop: 'createdAt', label: '创建时间', width: 170, formatter: (row) => formatDateTime(row.createdAt) },
]

function onPage(page) {
  list.pageNum.value = page
  list.reload()
}

function openDetail(row) {
  detailId.value = row.id
  detailOpen.value = true
}

function openLost(row) {
  lostTarget.value = row
  lostOpen.value = true
}

async function onCancel(row) {
  try {
    await ElMessageBox.confirm(
      `取消调拨单 ${row.allocationNo}？取消后不可恢复。`,
      '取消调拨单',
      { type: 'warning', confirmButtonText: '取消调拨单', cancelButtonText: '保留', confirmButtonClass: 'el-button--danger' },
    )
  } catch {
    return
  }
  try {
    await cancelAllocation(row.id)
    ElMessage.success('调拨单已取消')
    await list.reload()
  } catch {
    // 4008（已有出库明细）等错误已由请求层提示
  }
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
      title="调拨管理"
      subtitle="站间补袋：创建调拨单、跟踪出库与核收进度，处理在途遗失"
    >
      <el-button
        type="primary"
        :icon="Plus"
        @click="createOpen = true"
      >
        新建调拨单
      </el-button>
    </PageHeader>

    <FilterCard>
      <el-form-item label="状态">
        <el-select
          :model-value="list.query.status"
          clearable
          placeholder="全部状态"
          @update:model-value="(value) => (list.query.status = value)"
        >
          <el-option
            v-for="opt in statusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="相关站点">
        <el-select
          :model-value="list.query.stationId"
          clearable
          filterable
          placeholder="源站或目标站"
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
      <template #actions>
        <el-button @click="list.search">
          查询
        </el-button>
        <el-button
          link
          type="primary"
          @click="list.reset"
        >
          重置
        </el-button>
      </template>
    </FilterCard>

    <ListCard
      title="调拨单列表"
      :subtitle="`共 ${list.total.value} 张调拨单`"
    >
      <PageState
        :loading="list.loading.value"
        :error="list.errorMessage.value"
        :empty="list.records.value.length === 0"
        empty-text="还没有调拨单，点击右上角新建"
        empty-action="新建调拨单"
        empty-glyph="box"
        @retry="list.reload"
        @empty-action="createOpen = true"
      >
        <ResponsiveTable
          :data="list.records.value"
          :columns="columns"
          row-key="id"
          empty-text="没有符合条件的调拨单"
          :action-width="210"
        >
          <template #no="{ row }">
            <CodeText
              class="sems-key"
              :value="row.allocationNo"
            />
          </template>
          <template #status="{ row }">
            <el-tag
              :type="ALLOCATION_STATUS_TYPE[row.status] ?? 'info'"
              effect="light"
              size="small"
            >
              {{ enumLabel(ALLOCATION_STATUS, row.status) }}
            </el-tag>
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              @click="openDetail(row)"
            >
              详情
            </el-button>
            <el-button
              v-if="canCancelAllocation(row)"
              link
              type="danger"
              @click="onCancel(row)"
            >
              取消
            </el-button>
            <el-button
              v-if="canMarkAllocationLost(row)"
              link
              type="danger"
              @click="openLost(row)"
            >
              确认在途遗失
            </el-button>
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

    <AllocationFormDialog
      v-model="createOpen"
      @created="list.reload"
    />

    <AllocationDetailDrawer
      v-model="detailOpen"
      :allocation-id="detailId"
    />

    <AllocationLostDialog
      v-model="lostOpen"
      :allocation="lostTarget"
      @done="list.reload"
    />
  </div>
</template>
