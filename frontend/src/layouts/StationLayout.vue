<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AdminShell from '@/components/AdminShell.vue'
import RouteStage from '@/components/RouteStage.vue'
import { listStations } from '@/api/station'
import { menusUnder } from '@/utils/menu'
import { useUserStore } from '@/stores/user'
import { useWsStore } from '@/stores/ws'

// 站点端布局（PG-10~PG-17）：菜单由路由 meta 生成；登录后挂载即建立实时连接（幂等）
const router = useRouter()
const user = useUserStore()
const ws = useWsStore()

const menus = computed(() => menusUnder(router, '/station'))
const stationName = ref('')

onMounted(async () => {
  if (user.token) ws.connect(user.token)
  const stationId = user.profile?.stationId
  if (stationId == null) return
  try {
    const list = await listStations({ silent: true })
    stationName.value = list?.find((station) => station.id === stationId)?.name ?? ''
  } catch {
    // 站点名称只是顶栏展示，取不到时留空，不影响页面操作
    stationName.value = ''
  }
})
</script>

<template>
  <AdminShell
    :menus="menus"
    subtitle="站点端"
    :station-name="stationName"
  >
    <RouteStage />
  </AdminShell>
</template>
