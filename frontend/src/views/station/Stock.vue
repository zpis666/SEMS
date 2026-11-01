<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import DispatchForm from '@/views/station/components/DispatchForm.vue'
import ReceiveForm from '@/views/station/components/ReceiveForm.vue'
import StockInForm from '@/views/station/components/StockInForm.vue'
import StockRecordTable from '@/views/station/components/StockRecordTable.vue'
import { useUserStore } from '@/stores/user'
import './station.css'

// PG-11 出入库（FR-M3-05、FR-M3-08、FR-M3-10~FR-M3-12）：四个页签，页签状态同步到 ?tab=，刷新后保持
const TABS = ['stock-in', 'dispatch', 'receive', 'records']

const route = useRoute()
const router = useRouter()
const user = useUserStore()

const stationId = computed(() => user.profile?.stationId ?? null)

const active = computed({
  get: () => (TABS.includes(route.query.tab) ? route.query.tab : 'stock-in'),
  set: (name) => {
    router.replace({ query: { ...route.query, tab: name } })
  },
})
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="出入库"
      subtitle="新袋入库、调拨出库与核收、出入库流水"
    />
    <div class="sems-card sems-stock__card">
      <el-tabs
        v-model="active"
        lazy
      >
        <el-tab-pane
          label="新袋入库"
          name="stock-in"
        >
          <StockInForm />
        </el-tab-pane>
        <el-tab-pane
          label="调拨出库"
          name="dispatch"
        >
          <DispatchForm
            v-if="stationId != null"
            :station-id="stationId"
          />
        </el-tab-pane>
        <el-tab-pane
          label="调拨核收"
          name="receive"
        >
          <ReceiveForm
            v-if="stationId != null"
            :station-id="stationId"
          />
        </el-tab-pane>
        <el-tab-pane
          label="出入库流水"
          name="records"
        >
          <StockRecordTable />
        </el-tab-pane>
      </el-tabs>
    </div>
  </div>
</template>

<style scoped>
.sems-stock__card {
  min-width: 0;
}
</style>
