import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import './styles/tokens.css'
import './styles/element-override.css'
import './styles/patterns.css'
import App from './App.vue'
import router from './router'
import { setRequestHooks } from './utils/request'
import { useUserStore } from './stores/user'
import { useWsStore, WS_UNAUTHORIZED_EVENT } from './stores/ws'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)

// 认证副作用在入口接线：request / ws 不静态依赖 store 与 router，避免循环依赖
function loginLocation(redirect) {
  if (!redirect || redirect.startsWith('/login')) return { path: '/login' }
  return { path: '/login', query: { redirect } }
}

setRequestHooks({
  getToken: () => useUserStore().token,
  onUnauthorized: (redirect) => {
    useUserStore().clear()
    router.push(loginLocation(redirect))
  },
  onAccountDisabled: () => {
    useUserStore().clear()
    router.push({ path: '/login' })
  },
  onChangePassword: () => {
    router.push('/change-password')
  },
})

useWsStore().subscribe(WS_UNAUTHORIZED_EVENT, () => {
  useUserStore().clear()
  router.push({ path: '/login' })
})

app.use(router)
app.use(ElementPlus, { locale: zhCn })
app.mount('#app')
