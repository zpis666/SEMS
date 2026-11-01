import { computed, reactive, ref } from 'vue'
import { PAGE_MAX_SIZE } from '@/constants/limits'

// 分页列表（SDS 10.4、基线第 6 章分页约定）：F2 全部列表页共用，保证分页、筛选、三态行为一致。
// fetcher(params) 返回后端 PageResult {records, total, pageNum, pageSize}；页面在 fetcher 内传 { silent: true }，
// 错误由 PageState 内联展示并提供重试，避免与全局 Toast 重复。

export const DEFAULT_PAGE_SIZE = 10

// C-09 pageSize 上限：超出按上限截断，非法值回落默认值
export function clampPageSize(size) {
  const n = Math.floor(Number(size))
  if (!Number.isFinite(n)) return DEFAULT_PAGE_SIZE
  return Math.min(Math.max(n, 1), PAGE_MAX_SIZE)
}

// 空值筛选项（'' / null / undefined）不发给后端，避免枚举字段收到空串
export function compactQuery(query) {
  const out = {}
  for (const [key, value] of Object.entries(query)) {
    if (value === '' || value === null || value === undefined) continue
    out[key] = value
  }
  return out
}

/**
 * @param {(params: object) => Promise<{records: any[], total: number}>} fetcher
 * @param {{defaultQuery?: object, pageSize?: number, immediate?: boolean}} [options]
 */
export function usePagedList(fetcher, { defaultQuery = {}, pageSize = DEFAULT_PAGE_SIZE, immediate = false } = {}) {
  const query = reactive({ ...defaultQuery })
  const pageNum = ref(1)
  const pageSizeValue = ref(clampPageSize(pageSize))
  const records = ref([])
  const total = ref(0)
  const loading = ref(false)
  const error = ref(null)
  const errorMessage = computed(() => error.value?.message ?? '')
  let seq = 0 // 只采纳最后一次请求的结果，防止慢响应覆盖新筛选

  async function reload() {
    const current = ++seq
    loading.value = true
    error.value = null
    try {
      const page = await fetcher({
        ...compactQuery(query),
        pageNum: pageNum.value,
        pageSize: pageSizeValue.value,
      })
      if (current !== seq) return
      records.value = page?.records ?? []
      total.value = page?.total ?? 0
    } catch (err) {
      if (current !== seq) return
      error.value = err
    } finally {
      if (current === seq) loading.value = false
    }
  }

  // 改变筛选条件后调用：回到第 1 页
  function search() {
    pageNum.value = 1
    return reload()
  }

  // 清空筛选回到默认值，回到第 1 页
  function reset() {
    for (const key of Object.keys(query)) delete query[key]
    Object.assign(query, defaultQuery)
    pageNum.value = 1
    return reload()
  }

  // 每页条数变化：回到第 1 页，并截断到 C-09 上限
  function changePageSize(size) {
    pageSizeValue.value = clampPageSize(size)
    pageNum.value = 1
    return reload()
  }

  if (immediate) reload()

  return {
    query,
    pageNum,
    pageSize: pageSizeValue,
    records,
    total,
    loading,
    error,
    errorMessage,
    reload,
    search,
    reset,
    changePageSize,
  }
}
