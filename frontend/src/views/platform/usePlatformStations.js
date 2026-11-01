import { computed } from 'vue'
import { listStations } from '@/api/station'
import { useAsyncData } from '@/views/platform/useAsyncData'

// 平台端全部站点（含已停用：历史订单与袋可能落在停用站）。
// 用于筛选下拉与名称映射；表单内的站点选择仍用 StationSelect（只列启用站点）。
export function usePlatformStations() {
  const list = useAsyncData(() => listStations({ silent: true }), [])
  const byId = computed(() => new Map((list.data.value ?? []).map((station) => [station.id, station])))

  function nameOf(id) {
    if (id === null || id === undefined || id === '') return '—'
    return byId.value.get(id)?.name ?? `站点 ${id}`
  }

  return {
    stations: computed(() => list.data.value ?? []),
    loading: list.loading,
    error: list.error,
    load: list.load,
    nameOf,
  }
}
