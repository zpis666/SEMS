import { ref, shallowRef } from 'vue'

// 非分页数据的加载状态（分页列表用 usePagedList）。与 PageState 配合：错误内联展示并可重试。
// fetcher 内部传 { silent: true }，错误文案只在页面内展示，避免与全局提示重复。
// 只采纳最后一次请求的结果，防止慢响应覆盖新数据。
export function useAsyncData(fetcher, initial = null) {
  const data = shallowRef(initial)
  const loading = ref(false)
  const error = ref('')
  let seq = 0

  async function load() {
    const current = ++seq
    loading.value = true
    error.value = ''
    try {
      const result = await fetcher()
      if (current === seq) data.value = result
    } catch (err) {
      if (current === seq) error.value = err?.message || '加载失败，请稍后重试'
    } finally {
      if (current === seq) loading.value = false
    }
  }

  return { data, loading, error, load }
}
