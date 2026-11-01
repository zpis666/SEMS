<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Box, DocumentChecked, MagicStick, Refresh, RefreshRight, Switch, Tools } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import StatCard from '@/components/StatCard.vue'
import PendingRecycleList from '@/views/station/components/PendingRecycleList.vue'
import { getStationInventory } from '@/api/station'
import { useWsEvent } from '@/utils/useWsEvent'
import { useUserStore } from '@/stores/user'
import { usePendingRecycles } from '@/views/station/usePendingRecycles'
import './station.css'

// PG-10 工作台（SDS 10.6.2）：库存 KPI、低库存预警、待回收列表与快捷入口。
// 订阅 STOCK_CHANGED、TODO_CHANGED 与 ws:resync：消息只作为"有变化"的通知，收到后重新取数。
const router = useRouter()
const user = useUserStore()

const stationId = computed(() => user.profile?.stationId ?? null)

const inventory = ref(null)
const invLoading = ref(false)
const invError = ref('')
const { items: pendingItems, loading: pendingLoading, error: pendingError, load: loadPending } = usePendingRecycles()

async function loadInventory() {
  if (stationId.value == null) {
    invError.value = '当前账号未绑定站点，请联系平台管理员'
    return
  }
  invLoading.value = true
  invError.value = ''
  try {
    inventory.value = await getStationInventory(stationId.value, { silent: true })
  } catch (err) {
    invError.value = err?.message || '库存加载失败'
  } finally {
    invLoading.value = false
  }
}

function reloadAll() {
  loadInventory()
  loadPending()
}

// 后端 counts 含全部 8 个袋状态，缺失补 0（SDS 5.3.2）
const count = (status) => (inventory.value ? (inventory.value.counts?.[status] ?? 0) : null)
const belowWarning = computed(() => inventory.value?.belowWarning === true)
const warnThreshold = computed(() => inventory.value?.warnThreshold ?? null)
const availableHint = computed(() => {
  if (!inventory.value) return ''
  if (belowWarning.value) return `低于预警阈值 ${warnThreshold.value}`
  return `预警阈值 ${warnThreshold.value ?? '—'}`
})

const quickActions = [
  { label: '新袋入库', icon: Box, path: '/station/stock?tab=stock-in' },
  { label: '回收确认', icon: RefreshRight, path: '/station/recycle' },
  { label: '消毒登记', icon: MagicStick, path: '/station/disinfect' },
  { label: '库存盘点', icon: DocumentChecked, path: '/station/inventory' },
]

// 全部回收：把待回收袋码整体带到回收页（回收页对超上限部分截断并提示）
function recycleAll() {
  const codes = pendingItems.value.map((item) => item.bagCode).join(',')
  router.push({ path: '/station/recycle', query: { codes } })
}

useWsEvent('STOCK_CHANGED', reloadAll)
useWsEvent('TODO_CHANGED', loadPending)
useWsEvent('ws:resync', reloadAll)
onMounted(reloadAll)
</script>

<template>
  <div class="sems-page sems-workbench">
    <PageHeader
      title="工作台"
      subtitle="本站库存、待回收与常用操作"
    />

    <el-alert
      v-if="belowWarning"
      type="warning"
      show-icon
      :closable="false"
      title="可用库存低于预警阈值"
      :description="`当前可用 ${inventory?.available ?? 0} 只，预警阈值 ${warnThreshold} 只。请及时入库或与其他站点调拨。`"
    />

    <PageState
      v-if="invError"
      :error="invError"
      @retry="loadInventory"
    />

    <div class="sems-station-kpis">
      <StatCard
        label="可用库存"
        :value="inventory ? inventory.available : null"
        :icon="Box"
        :hint="availableHint"
        :hint-type="belowWarning ? 'danger' : 'info'"
        :loading="invLoading && !inventory"
      />
      <StatCard
        label="回收消毒中"
        :value="count('RECYCLING')"
        :icon="Refresh"
        :loading="invLoading && !inventory"
      />
      <StatCard
        label="维修中"
        :value="count('REPAIRING')"
        :icon="Tools"
        :loading="invLoading && !inventory"
      />
      <StatCard
        label="调拨在途"
        :value="count('TRANSFERRING')"
        :icon="Switch"
        :loading="invLoading && !inventory"
      />
      <StatCard
        label="待回收"
        :value="pendingLoading && !pendingItems.length ? null : pendingItems.length"
        :icon="RefreshRight"
        hint="申报归还到本站"
        :loading="pendingLoading && !pendingItems.length"
      />
    </div>

    <div class="sems-workbench__cols">
      <div class="sems-card">
        <div class="sems-workbench__head">
          <h2 class="sems-station-section-title">
            待回收（申报归还）
          </h2>
          <el-button
            v-if="pendingItems.length"
            type="primary"
            plain
            @click="recycleAll"
          >
            全部回收
          </el-button>
        </div>
        <PendingRecycleList
          mode="navigate"
          :items="pendingItems"
          :loading="pendingLoading"
          :error="pendingError"
          @retry="loadPending"
        />
      </div>

      <div class="sems-card">
        <h2 class="sems-station-section-title">
          快捷入口
        </h2>
        <div class="sems-workbench__quick">
          <button
            v-for="action in quickActions"
            :key="action.path"
            type="button"
            class="sems-workbench__tile"
            @click="router.push(action.path)"
          >
            <el-icon :size="22">
              <component :is="action.icon" />
            </el-icon>
            <span>{{ action.label }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sems-workbench__cols {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-workbench__cols > * {
  min-width: 0;
}

.sems-workbench__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
  margin-bottom: var(--sems-space-3);
}

.sems-workbench__head .sems-station-section-title {
  margin-bottom: 0;
}

.sems-workbench__quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sems-space-2);
}

.sems-workbench__tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sems-space-2);
  min-height: 72px;
  padding: var(--sems-space-3);
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
  color: var(--sems-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.sems-workbench__tile:hover {
  border-color: var(--sems-color-primary);
  color: var(--sems-color-primary);
}

.sems-workbench__tile:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-workbench__tile .el-icon {
  color: var(--sems-color-primary);
}

@media (max-width: 1200px) {
  .sems-workbench__cols {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
