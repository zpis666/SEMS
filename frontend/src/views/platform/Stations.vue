<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, WarningFilled } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listStationWarnings, updateStationStatus } from '@/api/station'
import { useWsEvent } from '@/utils/useWsEvent'
import { STATION_STATUS, enumLabel } from '@/constants/enums'
import { useAsyncData } from '@/views/platform/useAsyncData'
import { isBelowWarning } from '@/views/platform/platformRules'
import { usePlatformStations } from '@/views/platform/usePlatformStations'
import ListCard from '@/views/platform/components/ListCard.vue'
import StationFormDialog from '@/views/platform/components/StationFormDialog.vue'
import StationInventoryDrawer from '@/views/platform/components/StationInventoryDrawer.vue'

// PG-20 站点管理（UC-P-03 前置、FR-M3-01~FR-M3-04）
// 停用前置（基线 6）：站内仍有未结袋时后端返回 4011，提示由请求层按后端中文文案展示。
const stationList = usePlatformStations()
const warnings = useAsyncData(() => listStationWarnings({ silent: true }), [])

const busyId = ref(null)
const formOpen = ref(false)
const formTarget = ref(null)
const invOpen = ref(false)
const invTarget = ref(null)

const columns = [
  { prop: 'name', label: '名称', minWidth: 96, slot: 'name', primary: true },
  { prop: 'stationCode', label: '站点编码', minWidth: 96, slot: 'code' },
  { prop: 'address', label: '地址', minWidth: 160 },
  { prop: 'openHours', label: '营业时间', minWidth: 116, formatter: (row) => row.openHours || '—' },
  { prop: 'available', label: '可用库存', width: 88, slot: 'available' },
  { prop: 'warnThreshold', label: '预警阈值', width: 88 },
  { prop: 'warning', label: '预警', width: 124, slot: 'warning' },
  { prop: 'status', label: '启停', width: 120, slot: 'status' },
]

function rowClass(row) {
  return isBelowWarning(row) ? 'sems-row-warn' : ''
}

function refreshAll() {
  stationList.load()
  warnings.load()
}

function openCreate() {
  formTarget.value = null
  formOpen.value = true
}

function openEdit(row) {
  formTarget.value = row
  formOpen.value = true
}

function openInventory(row) {
  invTarget.value = row
  invOpen.value = true
}

async function onToggleStatus(row, next) {
  if (row?.id == null) return
  const enable = next === 'ENABLED'
  try {
    await ElMessageBox.confirm(
      enable
        ? `启用后 ${row.name} 可以继续办理取袋、入库等业务。`
        : `停用后 ${row.name} 不能再办理业务。若站内仍有未结袋，系统将拒绝停用。`,
      enable ? '启用站点' : '停用站点',
      { type: enable ? 'info' : 'warning', confirmButtonText: enable ? '启用' : '停用', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  busyId.value = row.id
  try {
    await updateStationStatus(row.id, { status: next })
    ElMessage.success(enable ? '站点已启用' : '站点已停用')
    refreshAll()
  } catch {
    // 4011 等错误已由请求层提示（后端中文文案），开关保持原状态
  } finally {
    busyId.value = null
  }
}

onMounted(refreshAll)
useWsEvent('ws:resync', refreshAll)
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="站点管理"
      subtitle="站点基础信息、可用库存与预警；停用站点前须先处理站内未结袋"
    >
      <el-button
        type="primary"
        :icon="Plus"
        @click="openCreate"
      >
        新建站点
      </el-button>
    </PageHeader>

    <section class="sems-card sems-warn">
      <header class="sems-card__head sems-warn__head">
        <div class="sems-warn__heading">
          <el-icon
            class="sems-warn__icon"
            :size="18"
          >
            <WarningFilled />
          </el-icon>
          <h2 class="sems-card__title">
            低库存预警
          </h2>
          <span
            v-if="warnings.data.value.length"
            class="sems-warn__count sems-num"
          >{{ warnings.data.value.length }}</span>
        </div>
        <p class="sems-card__sub">
          可用库存低于预警阈值的启用站点
        </p>
      </header>
      <PageState
        :loading="warnings.loading.value"
        :error="warnings.error.value"
        :empty="warnings.data.value.length === 0"
        empty-text="当前没有低库存站点"
        empty-glyph="box"
        @retry="warnings.load"
      >
        <ul class="sems-warn__list">
          <li
            v-for="item in warnings.data.value"
            :key="item.id"
            class="sems-warn__item"
          >
            <el-tag
              type="danger"
              effect="light"
              size="small"
            >
              {{ item.name }}
            </el-tag>
            <span class="sems-num sems-warn__nums">
              可用 <strong>{{ item.available }}</strong> / 预警 {{ item.warnThreshold }}
            </span>
          </li>
        </ul>
      </PageState>
    </section>

    <ListCard
      title="站点列表"
      :subtitle="`共 ${stationList.stations.value.length} 个站点`"
    >
      <PageState
        :loading="stationList.loading.value"
        :error="stationList.error.value"
        :empty="stationList.stations.value.length === 0"
        empty-text="还没有站点，点击右上角新建"
        empty-action="新建站点"
        empty-glyph="box"
        @retry="stationList.load"
        @empty-action="openCreate"
      >
        <ResponsiveTable
          :data="stationList.stations.value"
          :columns="columns"
          :row-class="rowClass"
          row-key="id"
          empty-text="还没有站点"
          :action-width="150"
        >
          <template #name="{ row }">
            <span class="sems-key">{{ row.name }}</span>
          </template>
          <template #code="{ row }">
            <span class="sems-code">{{ row.stationCode }}</span>
          </template>
          <template #available="{ row }">
            <span class="sems-num">{{ row.available }}</span>
          </template>
          <template #warning="{ row }">
            <el-tag
              v-if="isBelowWarning(row)"
              type="danger"
              effect="light"
              size="small"
            >
              <el-icon>
                <WarningFilled />
              </el-icon>
              低于预警
            </el-tag>
            <span
              v-else
              class="sems-muted"
            >正常</span>
          </template>
          <template #status="{ row }">
            <!-- el-table 会在隐藏的测量区用空行渲染插槽，此时没有 id，不挂载开关（否则 ElSwitch 启动即发出更新事件） -->
            <div
              v-if="row.id != null"
              class="sems-switch-cell"
            >
              <el-switch
                :model-value="row.status"
                active-value="ENABLED"
                inactive-value="DISABLED"
                :disabled="busyId === row.id"
                :aria-label="`${row.name} 启停`"
                @update:model-value="(value) => onToggleStatus(row, value)"
              />
              <span class="sems-muted">{{ enumLabel(STATION_STATUS, row.status) }}</span>
            </div>
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button
              link
              type="primary"
              @click="openInventory(row)"
            >
              库存详情
            </el-button>
          </template>
        </ResponsiveTable>
      </PageState>
    </ListCard>

    <StationFormDialog
      v-model="formOpen"
      :station="formTarget"
      @saved="refreshAll"
    />

    <StationInventoryDrawer
      v-model="invOpen"
      :station="invTarget"
    />
  </div>
</template>

<style scoped>
.sems-warn {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
}

.sems-warn__head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sems-space-1);
  margin-bottom: 0;
}

.sems-warn__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-warn__icon {
  color: var(--sems-color-danger);
}

.sems-warn__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--sems-radius-full);
  background-color: var(--sems-color-danger-soft);
  color: var(--sems-color-danger);
  font-size: var(--sems-text-xs);
  font-weight: 600;
}

.sems-warn__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sems-space-2) var(--sems-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--sems-text-regular);
}

.sems-warn__item {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-warn__nums strong {
  font-weight: 600;
  color: var(--sems-color-danger);
}

.sems-switch-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

/* 低于预警的站点行高亮（视觉规范：警告浅底，不只靠颜色，另有"低于预警"标签） */
:deep(.sems-row-warn > td.el-table__cell) {
  background-color: var(--sems-color-warning-soft);
}

:deep(.sems-row-warn) {
  background-color: var(--sems-color-warning-soft);
}
</style>
