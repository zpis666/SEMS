// 组件测试的 DOM 替身（jsdom 不实现下列 API）：
// - matchMedia：按 "(max-width: Npx) and (min-width: Npx)" 计算，视口宽度可切换并触发 change
// - ResizeObserver：Element Plus 表格与图表会使用，测试中只需空实现
import ElementPlus from 'element-plus'

// 组件挂载时统一使用的全局配置（注册 Element Plus 组件）
export const elementGlobal = { plugins: [ElementPlus] }

function evaluateQuery(query, width) {
  return query.split(' and ').every((part) => {
    const m = /\((min|max)-width:\s*(\d+)px\)/.exec(part.trim())
    if (!m) return false
    const limit = Number(m[2])
    return m[1] === 'max' ? width <= limit : width >= limit
  })
}

// 安装可切换宽度的 matchMedia；返回 setWidth(w)，会通知所有 change 监听器
export function installViewport(initialWidth = 1440) {
  const state = { width: initialWidth, listeners: new Set() }
  window.innerWidth = initialWidth
  window.matchMedia = (query) => {
    const mql = {
      media: query,
      get matches() {
        return evaluateQuery(query, state.width)
      },
      addEventListener: (_type, fn) => state.listeners.add(fn),
      removeEventListener: (_type, fn) => state.listeners.delete(fn),
      addListener: (fn) => state.listeners.add(fn),
      removeListener: (fn) => state.listeners.delete(fn),
    }
    return mql
  }
  return {
    setWidth(width) {
      state.width = width
      window.innerWidth = width
      for (const fn of [...state.listeners]) fn({ matches: evaluateQuery('', width) })
    },
  }
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
