import { describe, expect, it, vi } from 'vitest'
import { clampPageSize, compactQuery, usePagedList } from '@/utils/usePagedList'

// F2 列表页共用的分页状态：筛选、翻页、重试、C-09 上限
describe('usePagedList', () => {
  it('pageSize 截断到 C-09 上限 100，非法值回落默认 10', () => {
    expect(clampPageSize(500)).toBe(100)
    expect(clampPageSize(0)).toBe(1)
    expect(clampPageSize('abc')).toBe(10)
    expect(clampPageSize(20)).toBe(20)
  })

  it('空值筛选项不进入请求参数', () => {
    expect(compactQuery({ status: '', spec: null, batchNo: undefined, stationId: 3 })).toEqual({ stationId: 3 })
  })

  it('reload 带上 query、pageNum、pageSize 并写入结果', async () => {
    const fetcher = vi.fn(async () => ({ records: [{ id: 1 }], total: 1 }))
    const list = usePagedList(fetcher, { defaultQuery: { status: '' }, pageSize: 20 })
    list.query.status = 'IDLE'
    await list.reload()
    expect(fetcher).toHaveBeenCalledWith({ status: 'IDLE', pageNum: 1, pageSize: 20 })
    expect(list.records.value).toEqual([{ id: 1 }])
    expect(list.total.value).toBe(1)
    expect(list.loading.value).toBe(false)
  })

  it('search 回到第 1 页，changePageSize 同样回到第 1 页', async () => {
    const fetcher = vi.fn(async () => ({ records: [], total: 0 }))
    const list = usePagedList(fetcher)
    list.pageNum.value = 3
    await list.search()
    expect(list.pageNum.value).toBe(1)
    list.pageNum.value = 2
    await list.changePageSize(500)
    expect(list.pageNum.value).toBe(1)
    expect(list.pageSize.value).toBe(100)
  })

  it('失败时记录错误并可由 reload 重试；reset 恢复默认筛选', async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络异常，请检查网络后重试'))
      .mockResolvedValue({ records: [{ id: 2 }], total: 1 })
    const list = usePagedList(fetcher, { defaultQuery: { spec: 'S' } })
    await list.reload()
    expect(list.errorMessage.value).toBe('网络异常，请检查网络后重试')
    await list.reload()
    expect(list.error.value).toBeNull()
    expect(list.records.value).toEqual([{ id: 2 }])

    list.query.spec = 'L'
    await list.reset()
    expect(list.query.spec).toBe('S')
    expect(fetcher).toHaveBeenLastCalledWith({ spec: 'S', pageNum: 1, pageSize: 10 })
  })

  it('只采纳最后一次请求的结果（慢响应不覆盖新筛选）', async () => {
    let resolveSlow
    const fetcher = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSlow = resolve)))
      .mockResolvedValueOnce({ records: [{ id: 'new' }], total: 1 })
    const list = usePagedList(fetcher)
    const slow = list.reload()
    await list.search()
    resolveSlow({ records: [{ id: 'old' }], total: 9 })
    await slow
    expect(list.records.value).toEqual([{ id: 'new' }])
    expect(list.total.value).toBe(1)
  })
})
