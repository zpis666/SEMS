// 客户端请求号（BorrowReq.clientRequestId，基线 8：点击"确认"时生成一次，重试复用）

export function newClientRequestId() {
  const c = globalThis.crypto
  if (typeof c?.randomUUID === 'function') return c.randomUUID()
  if (typeof c?.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40 // 版本 4
    b[8] = (b[8] & 0x3f) | 0x80 // 变体 RFC 4122
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  // 不回退到 Math.random：幂等键需要真随机
  throw new Error('当前环境不支持安全随机数')
}
