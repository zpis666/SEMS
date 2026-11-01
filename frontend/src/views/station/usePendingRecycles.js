import { ref } from 'vue'
import { listPendingRecycles } from '@/api/recycle'
import { FALLBACK_TEXT } from '@/constants/errors'

// 本站待回收（申报归还）列表（FR-M3-07）：工作台与回收页共用。
// 不分页（后端直接返回本站全部 RETURNING 订单）；失败时由 PageState 展示原因并提供重试。
export function usePendingRecycles() {
  const items = ref([])
  const loading = ref(false)
  const error = ref('')

  async function load() {
    loading.value = true
    error.value = ''
    try {
      items.value = (await listPendingRecycles({ silent: true })) ?? []
    } catch (err) {
      error.value = err?.message || FALLBACK_TEXT
    } finally {
      loading.value = false
    }
  }

  return { items, loading, error, load }
}
