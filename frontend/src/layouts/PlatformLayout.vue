<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import AdminShell from '@/components/AdminShell.vue'
import RouteStage from '@/components/RouteStage.vue'
import { menusUnder } from '@/utils/menu'
import { useUserStore } from '@/stores/user'
import { useWsStore } from '@/stores/ws'

// 平台端布局（PG-18~PG-24）：菜单由路由 meta 生成；登录后挂载即建立实时连接（幂等）
const router = useRouter()
const user = useUserStore()
const ws = useWsStore()

const menus = computed(() => menusUnder(router, '/platform'))

onMounted(() => {
  if (user.token) ws.connect(user.token)
})
</script>

<template>
  <AdminShell
    :menus="menus"
    subtitle="平台端"
  >
    <RouteStage />
  </AdminShell>
</template>
