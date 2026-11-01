import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/utils/request'
import { makeBagCode } from '@/test/bagCode'
import { elementGlobal } from '@/test/dom'
import CameraScanner from '@/components/CameraScanner.vue'
import { getBag } from '@/api/bag'
import { borrowBag } from '@/api/order'
import ScanBorrow from './ScanBorrow.vue'

// vue-router 替身：页面只读 route.params、调用 router.push / replace
const { routeState, routerMock } = vi.hoisted(() => ({
  routeState: { params: {} },
  routerMock: { push: vi.fn(), replace: vi.fn() },
}))

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => routerMock,
}))

vi.mock('@/api/bag', () => ({ getBag: vi.fn() }))
vi.mock('@/api/order', () => ({ borrowBag: vi.fn() }))

const BAG_CODE = makeBagCode('L', '2609', '00042')
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function bagDetail(overrides = {}) {
  return {
    bagCode: BAG_CODE,
    spec: 'L',
    status: 'IDLE',
    stationId: 1,
    stationName: '东区站',
    borrowable: true,
    ...overrides,
  }
}

function mountPage(params = {}) {
  routeState.params = params
  const pinia = createPinia()
  return mount(ScanBorrow, {
    global: {
      plugins: [pinia, ...elementGlobal.plugins],
      stubs: { CameraScanner: true },
    },
  })
}

function findButton(wrapper, label) {
  return wrapper.findAll('button').find((b) => b.text().includes(label))
}

// 落地页进入 → 查袋成功 → 选择取件 → 点击确认
async function borrowFromLanding(wrapper) {
  await flushPromises()
  await wrapper.find('[data-testid="purpose-PICKUP"]').trigger('click')
  await findButton(wrapper, '确认取袋').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.mocked(getBag).mockReset()
  vi.mocked(borrowBag).mockReset()
  routerMock.push.mockReset()
  routerMock.replace.mockReset()
  vi.mocked(getBag).mockResolvedValue(bagDetail())
})

afterEach(() => {
  routeState.params = {}
})

// UT-FE：扫码页四种情况（成功 / 业务失败 / 畸形应答 / 超时重试复用 clientRequestId）
describe('ScanBorrow 扫码取袋页', () => {
  it('成功：确认后进入结果卡，展示订单号与启用登记入口', async () => {
    vi.mocked(borrowBag).mockResolvedValue({
      orderNo: 'OD202611020001',
      bagCode: BAG_CODE,
      orderType: 'PICKUP',
      status: 'PENDING_USE',
    })
    const wrapper = mountPage({ bagCode: BAG_CODE })

    await borrowFromLanding(wrapper)

    expect(borrowBag).toHaveBeenCalledTimes(1)
    expect(borrowBag.mock.calls[0][0]).toMatchObject({ bagCode: BAG_CODE, orderType: 'PICKUP' })
    expect(wrapper.text()).toContain('取袋成功')
    expect(wrapper.text()).toContain('OD202611020001')
    expect(findButton(wrapper, '去启用登记')).toBeTruthy()
  })

  it('业务失败（4003 库存不足）：进入错误阶段并展示原因与重新扫码', async () => {
    vi.mocked(borrowBag).mockRejectedValue(new ApiError(4003, '本站可用库存不足'))
    const wrapper = mountPage({ bagCode: BAG_CODE })

    await borrowFromLanding(wrapper)

    expect(wrapper.text()).toContain('取袋未成功')
    expect(wrapper.text()).toContain('本站可用库存不足')
    expect(findButton(wrapper, '重新扫码')).toBeTruthy()
    expect(findButton(wrapper, '确认取袋')).toBeUndefined()
  })

  it('畸形应答（缺订单号）：进入错误阶段，页面不崩溃', async () => {
    vi.mocked(borrowBag).mockResolvedValue({ bagCode: BAG_CODE })
    const wrapper = mountPage({ bagCode: BAG_CODE })

    await borrowFromLanding(wrapper)

    expect(wrapper.text()).toContain('取袋结果未确认')
    expect(wrapper.text()).not.toContain('取袋成功')
    expect(findButton(wrapper, '重新扫码')).toBeTruthy()
  })

  it('超时后重试两次，三次请求的 clientRequestId 相同', async () => {
    vi.mocked(borrowBag)
      .mockRejectedValueOnce(new ApiError(-1))
      .mockRejectedValueOnce(new ApiError(-1))
      .mockResolvedValueOnce({ orderNo: 'OD202611020002', bagCode: BAG_CODE, orderType: 'PICKUP' })
    const wrapper = mountPage({ bagCode: BAG_CODE })
    await flushPromises()
    await wrapper.find('[data-testid="purpose-PICKUP"]').trigger('click')

    // 第一次：超时，回到确认页并提示可重试，幂等键保留
    await findButton(wrapper, '确认取袋').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('网络超时，可重试')
    expect(wrapper.text()).not.toContain('取袋未成功')

    // 第二次重试：仍超时
    await findButton(wrapper, '确认取袋').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('网络超时，可重试')

    // 第三次重试：成功
    await findButton(wrapper, '确认取袋').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('取袋成功')

    expect(borrowBag).toHaveBeenCalledTimes(3)
    const ids = borrowBag.mock.calls.map((call) => call[0].clientRequestId)
    expect(ids[0]).toMatch(UUID_RE)
    expect(new Set(ids).size).toBe(1)
  })
})

describe('ScanBorrow 扫码与确认细节', () => {
  it('手动输入的袋码校验位错误：即时提示且不发起查袋', async () => {
    const wrapper = mountPage()
    await flushPromises()

    const bad = BAG_CODE.slice(0, -1) + (BAG_CODE.endsWith('A') ? 'B' : 'A')
    wrapper.findComponent(CameraScanner).vm.$emit('detected', bad)
    await flushPromises()

    expect(wrapper.text()).toContain('不是有效的袋码')
    expect(getBag).not.toHaveBeenCalled()
  })

  it('手输框：满 18 位且校验位错误时即时提示，不发起查袋', async () => {
    const wrapper = mountPage()
    await flushPromises()
    const bad = BAG_CODE.slice(0, -1) + (BAG_CODE.endsWith('A') ? 'B' : 'A')

    await wrapper.find('.sems-scan__manual input').setValue(bad)
    await flushPromises()

    expect(wrapper.text()).toContain('袋码格式或校验位不正确')
    expect(getBag).not.toHaveBeenCalled()
  })

  it('手输框：未满长度回车时提示袋码不完整，满长度的有效袋码回车后查袋', async () => {
    const wrapper = mountPage()
    await flushPromises()
    const input = wrapper.find('.sems-scan__manual input')

    await input.setValue('SJB-L-26')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.text()).toContain('袋码不完整')
    expect(getBag).not.toHaveBeenCalled()

    await input.setValue(BAG_CODE)
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(getBag).toHaveBeenCalledWith(BAG_CODE, expect.anything())
    expect(wrapper.text()).toContain('东区站')
  })

  it('有效袋码：查袋后进入确认页，展示袋信息', async () => {
    const wrapper = mountPage()
    await flushPromises()

    wrapper.findComponent(CameraScanner).vm.$emit('detected', `https://sems.example/m/bag/${BAG_CODE}`)
    await flushPromises()

    expect(getBag).toHaveBeenCalledWith(BAG_CODE, expect.anything())
    expect(wrapper.text()).toContain(BAG_CODE)
    expect(wrapper.text()).toContain('东区站')
  })

  it('袋不可取：确认按钮禁用并给出原因', async () => {
    vi.mocked(getBag).mockResolvedValue(bagDetail({ status: 'DELIVERING', borrowable: false }))
    const wrapper = mountPage({ bagCode: BAG_CODE })
    await flushPromises()
    await wrapper.find('[data-testid="purpose-PICKUP"]').trigger('click')

    expect(wrapper.text()).toContain('暂不可取用')
    expect(findButton(wrapper, '确认取袋').attributes('disabled')).toBeDefined()
    expect(borrowBag).not.toHaveBeenCalled()
  })

  it('查袋失败（3002）：进入错误阶段', async () => {
    vi.mocked(getBag).mockRejectedValue(new ApiError(3002, '数据不存在或已被删除'))
    const wrapper = mountPage({ bagCode: BAG_CODE })
    await flushPromises()

    expect(wrapper.text()).toContain('查不到这只袋子')
    expect(wrapper.text()).toContain('数据不存在或已被删除')
  })
})
