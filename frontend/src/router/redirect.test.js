import { describe, expect, it } from 'vitest'
import { safeRedirect } from '@/router/redirect'

// UT-FE：回跳地址校验（SDS 10.2，防开放重定向）
describe('safeRedirect', () => {
  it('站内绝对路径通过', () => {
    expect(safeRedirect('/m/orders', '/m/home')).toBe('/m/orders')
    expect(safeRedirect('/station/bags?page=2', '/station/workbench')).toBe('/station/bags?page=2')
  })

  it.each([
    ['双斜杠协议相对地址', '//evil.com'],
    ['绝对外链', 'https://evil.com'],
    ['反斜杠变体', '/\\evil.com'],
    ['制表符混淆（浏览器会去掉制表符）', '/\t/evil.com'],
    ['换行混淆', '/\n/evil.com'],
    ['不以 / 开头的相对路径', 'evil.com'],
    ['含反斜杠', '/m\\orders'],
    ['空串', ''],
  ])('拒绝 %s → 回退', (_label, raw) => {
    expect(safeRedirect(raw, '/m/home')).toBe('/m/home')
  })

  it('缺省值与非字符串回退', () => {
    expect(safeRedirect(undefined, '/m/home')).toBe('/m/home')
    expect(safeRedirect(null, '/m/home')).toBe('/m/home')
    expect(safeRedirect(['/m/orders'], '/m/home')).toBe('/m/home')
  })
})
