<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Plus } from '@element-plus/icons-vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listBags } from '@/api/bag'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { BAG_SPEC, enumOptions } from '@/constants/enums'
import { bagStatusOptions } from '@/constants/status'
import { formatDateTime } from '@/utils/format'
import { downloadBatchZip } from '@/views/platform/downloads'
import { usePlatformStations } from '@/views/platform/usePlatformStations'
import BagBatchDialog from '@/views/platform/components/BagBatchDialog.vue'
import BagDetailDrawer from '@/views/platform/components/BagDetailDrawer.vue'
import FilterCard from '@/views/platform/components/FilterCard.vue'
import ListCard from '@/views/platform/components/ListCard.vue'
import PagerBar from '@/views/platform/components/PagerBar.vue'

// PG-21 快递袋管理（UC-P-02、FR-M4-01、FR-M4-03~FR-M4-05）
// 主操作"批量建档"；台账可按批次下载二维码 ZIP；行操作打开详情抽屉（二维码 + 追溯）。
const stationList = usePlatformStations()
const list = usePagedList((params) => listBags(params, { silent: true }), { immediate: true })

const specOptions = enumOptions(BAG_SPEC)
const createOpen = ref(false)
const detailOpen = ref(false)
const detailCode = ref('')
const zipBatch = ref('')
const zipBusy = ref(false)

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'code', primary: true },
  { prop: 'spec', label: '规格', width: 80 },
  { prop: 'stationId', label: '所属站点', minWidth: 120, formatter: (row) => stationList.nameOf(row.stationId) },
  { prop: 'status', label: '状态', width: 130, slot: 'status' },
  {
    prop: 'useCount',
    label: '复用次数',
    width: 110,
    formatter: (row) => `${row.useCount ?? 0} / ${row.maxUseCount ?? '—'}`,
  },
  { prop: 'batchNo', label: '批次号', minWidth: 150, slot: 'batch' },
  { prop: 'createdAt', label: '建档时间', width: 170, formatter: (row) => formatDateTime(row.createdAt) },
]

function onPage(page) {
  list.pageNum.value = page
  list.reload()
}

function openDetail(row) {
  detailCode.value = row.bagCode
  detailOpen.value = true
}

// 建档成功后刷新台账，便于立即看到新袋（结果对话框仍停留在页面上）
function onCreated() {
  list.reload()
}

async function onDownloadBatch() {
  const batchNo = zipBatch.value.trim()
  if (!batchNo) {
    ElMessage.warning('请先输入批次号')
    return
  }
  zipBusy.value = true
  try {
    await downloadBatchZip(batchNo)
  } catch {
    // 错误（如 3002 批次不存在）已由请求层提示
  } finally {
    zipBusy.value = false
  }
}

onMounted(() => stationList.load())
useWsEvent('ws:resync', () => {
  stationList.load()
  list.reload()
})
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="快递袋管理"
      subtitle="批量建档生成袋码与二维码；台账可按批次下载二维码 ZIP，并查看单袋流转"
    >
      <el-button
        type="primary"
        :icon="Plus"
        @click="createOpen = true"
      >
        批量建档
      </el-button>
    </PageHeader>

    <section class="sems-card sems-zip">
      <div class="sems-zip__label">
        按批次下载二维码
      </div>
      <el-input
        v-model="zipBatch"
        class="sems-zip__input"
        maxlength="20"
        clearable
        placeholder="输入建档批次号"
        @keyup.enter="onDownloadBatch"
      />
      <el-button
        :icon="Download"
        :loading="zipBusy"
        @click="onDownloadBatch"
      >
        下载 ZIP
      </el-button>
    </section>

    <FilterCard>
      <el-form-item label="站点">
        <el-select
          :model-value="list.query.stationId"
          clearable
          filterable
          placeholder="全部站点"
          @update:model-value="(value) => (list.query.stationId = value)"
        >
          <el-option
            v-for="station in stationList.stations.value"
            :key="station.id"
            :label="station.name"
            :value="station.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select
          :model-value="list.query.status"
          clearable
          placeholder="全部状态"
          @update:model-value="(value) => (list.query.status = value)"
        >
          <el-option
            v-for="opt in bagStatusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="规格">
        <el-select
          :model-value="list.query.spec"
          clearable
          placeholder="全部规格"
          @update:model-value="(value) => (list.query.spec = value)"
        >
          <el-option
            v-for="opt in specOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="批次号">
        <el-input
          :model-value="list.query.batchNo"
          clearable
          maxlength="20"
          placeholder="批次号"
          @update:model-value="(value) => (list.query.batchNo = value)"
          @keyup.enter="list.search"
        />
      </el-form-item>
      <el-form-item label="袋码">
        <el-input
          :model-value="list.query.bagCode"
          clearable
          maxlength="18"
          placeholder="完整袋码"
          @update:model-value="(value) => (list.query.bagCode = value)"
          @keyup.enter="list.search"
        />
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
      title="袋台账"
      :subtitle="`共 ${list.total.value} 只袋`"
    >
      <PageState
        :loading="list.loading.value"
        :error="list.errorMessage.value"
        :empty="list.records.value.length === 0"
        empty-text="没有符合条件的快递袋"
        empty-glyph="bag"
        @retry="list.reload"
      >
        <ResponsiveTable
          :data="list.records.value"
          :columns="columns"
          row-key="id"
          empty-text="没有符合条件的快递袋"
          :action-width="90"
        >
          <template #code="{ row }">
            <CodeText
              class="sems-key"
              :value="row.bagCode"
            />
          </template>
          <template #status="{ row }">
            <BagStatusTag :status="row.status" />
          </template>
          <template #batch="{ row }">
            <CodeText :value="row.batchNo || ''" />
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              @click="openDetail(row)"
            >
              详情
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

    <BagBatchDialog
      v-model="createOpen"
      @created="onCreated"
    />

    <BagDetailDrawer
      v-model="detailOpen"
      :bag-code="detailCode"
    />
  </div>
</template>

<style scoped>
.sems-zip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
}

.sems-zip__label {
  font-size: var(--sems-text-base);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-zip__input {
  width: 260px;
  max-width: 100%;
}

@media (max-width: 767px) {
  .sems-zip {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }

  .sems-zip__label {
    grid-column: 1 / -1;
  }

  .sems-zip__input {
    width: 100%;
    min-width: 0;
  }
}
</style>
