import { describe, expect, it } from 'vitest'
import { useAsyncData } from '@/views/platform/useAsyncData'

// 非分页数据的加载状态：成功写入、失败保留旧数据并给出中文文案、只采纳最后一次请求
function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useAsyncData', () => {
  it('成功时写入数据并结束加载态', async () => {
    const state = useAsyncData(async () => ({ total: 3 }), null)
    expect(state.data.value).toBeNull()
    const pending = state.load()
    expect(state.loading.value).toBe(true)
    await pending
    expect(state.loading.value).toBe(false)
    expect(state.data.value).toEqual({ total: 3 })
    expect(state.error.value).toBe('')
  })

  it('失败时记录错误文案，并保留上一次的数据', async () => {
    let fail = false
    const state = useAsyncData(async () => {
      if (fail) throw new Error('网络异常，请检查网络后重试')
      return [1, 2]
    }, [])
    await state.load()
    fail = true
    await state.load()
    expect(state.error.value).toBe('网络异常，请检查网络后重试')
    expect(state.data.value).toEqual([1, 2])
    expect(state.loading.value).toBe(false)
  })

  it('错误对象无文案时给出兜底提示', async () => {
    const state = useAsyncData(async () => {
      throw new Error('')
    })
    await state.load()
    expect(state.error.value).toBe('加载失败，请稍后重试')
  })

  it('只采纳最后一次请求的结果，慢响应不覆盖新数据', async () => {
    const first = deferred()
    const second = deferred()
    const queue = [first, second]
    const state = useAsyncData(() => queue.shift().promise, null)

    const p1 = state.load()
    const p2 = state.load()
    second.resolve('new')
    await p2
    first.resolve('old')
    await p1
    expect(state.data.value).toBe('new')
    expect(state.loading.value).toBe(false)
  })
})
