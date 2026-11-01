// 登录后回跳地址校验（SDS 10.2）：只接受站内绝对路径，防止开放重定向。
// 以 / 开头；不能以 // 或 /\ 开头（浏览器会把它们当作外部地址）；不含反斜杠与空白控制字符
// （浏览器解析 URL 时会去掉制表符与换行，"/\t/evil.com" 同样会变成外链）。
const CONTROL_OR_BACKSLASH_RE = /[\u0000- \u007f\\]/

export function safeRedirect(raw, fallback) {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return fallback
  if (raw.startsWith('//')) return fallback
  if (CONTROL_OR_BACKSLASH_RE.test(raw)) return fallback
  return raw
}
