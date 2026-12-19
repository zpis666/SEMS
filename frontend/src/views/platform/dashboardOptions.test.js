import { describe, expect, it } from 'vitest'
import { BAG_STATUS } from '@/constants/status'
import {
  STATUS_COLOR_VAR,
  pieTotal,
  statusPieOption,
  statusSegments,
  stockOption,
  trendOption,
  turnoverOption,
} from '@/views/platform/dashboardOptions'

// 颜色解析桩：返回变量名本身，便于断言"颜色来自令牌而非写死的色值"
const cv = (name) => name

describe('看板颜色令牌（视觉规范第 5、7 节）', () => {
  it('8 个袋状态都有对应的颜色变量', () => {
    expect(Object.keys(STATUS_COLOR_VAR).sort()).toEqual(Object.keys(BAG_STATUS).sort())
    for (const name of Object.values(STATUS_COLOR_VAR)) {
      expect(name).toMatch(/^--sems-/)
    }
  })

  it('同为 primary/danger/info 类型的状态在图表中使用不同的颜色变量', () => {
    expect(STATUS_COLOR_VAR.DELIVERING).not.toBe(STATUS_COLOR_VAR.TRANSFERRING)
    expect(STATUS_COLOR_VAR.REPAIRING).not.toBe(STATUS_COLOR_VAR.LOST)
    expect(STATUS_COLOR_VAR.PENDING_IN).not.toBe(STATUS_COLOR_VAR.SCRAPPED)
  })
})

describe('订单趋势折线图', () => {
  it('三条序列为取件、寄件、完成，类目为 MM-dd', () => {
    const option = trendOption(
      { dates: ['2026-10-31', '2026-11-01'], pickup: [1, 2], send: [0, 1], finished: [0, 0] },
      cv,
    )
    expect(option.xAxis.data).toEqual(['10-31', '11-01'])
    expect(option.series.map((s) => s.name)).toEqual(['取件', '寄件', '完成'])
    expect(option.series[0].data).toEqual([1, 2])
    expect(option.series[0].itemStyle.color).toBe('--sems-color-primary')
  })
})

describe('库存分布堆叠柱图', () => {
  it('按站点堆叠，段颜色取自状态映射，名称用中文', () => {
    const option = stockOption(
      { stations: ['A站', 'B站'], series: [{ status: 'IDLE', data: [3, 0] }, { status: 'DELIVERING', data: [1, 2] }] },
      cv,
    )
    expect(option.xAxis.data).toEqual(['A站', 'B站'])
    expect(option.series.every((s) => s.stack === 'stock')).toBe(true)
    expect(option.series[0].name).toBe('空闲')
    expect(option.series[0].itemStyle.color).toBe('--sems-color-success')
    expect(option.series[1].itemStyle.color).toBe('--sems-color-primary')
  })
})

describe('站点周转率柱图', () => {
  it('数值为比值，提示与坐标轴使用百分比', () => {
    const option = turnoverOption([{ stationName: 'A站', turnover: 0.35 }], cv)
    expect(option.series[0].data).toEqual([0.35])
    expect(option.tooltip.valueFormatter(0.35)).toBe('35.0%')
    expect(option.yAxis.axisLabel.formatter(0.5)).toBe('50%')
    expect(option.series[0].label.formatter({ value: 0.123 })).toBe('12.3%')
  })
})

describe('袋状态占比环形图', () => {
  it('8 态全部给出，缺失补 0，合计可用 pieTotal 计算', () => {
    const distribution = { IDLE: 4, DELIVERING: 2, LOST: 1 }
    const option = statusPieOption(distribution, cv)
    const data = option.series[0].data
    expect(data).toHaveLength(8)
    expect(data.find((d) => d.name === '空闲').value).toBe(4)
    expect(data.find((d) => d.name === '报废').value).toBe(0)
    expect(pieTotal(distribution)).toBe(7)
    expect(pieTotal(null)).toBe(0)
  })
})

describe('袋状态分布条（看板时刻）', () => {
  it('按 8 态顺序给出数量、占比与颜色变量，零值保留', () => {
    const segs = statusSegments({ IDLE: 4, DELIVERING: 2, LOST: 1 })
    expect(segs).toHaveLength(8)
    expect(segs.map((s) => s.status)).toEqual(Object.keys(BAG_STATUS))
    const idle = segs.find((s) => s.status === 'IDLE')
    expect(idle).toMatchObject({
      label: '空闲',
      count: 4,
      percentText: '57.1%',
      colorVar: STATUS_COLOR_VAR.IDLE,
    })
    expect(idle.ratio).toBeCloseTo(4 / 7)
    expect(segs.find((s) => s.status === 'SCRAPPED')).toMatchObject({ count: 0, ratio: 0, percentText: '0.0%' })
  })

  it('全为 0 或空对象时各段占比为 0，不产生 NaN', () => {
    for (const dist of [{}, null, { IDLE: 0 }]) {
      const segs = statusSegments(dist)
      expect(segs.every((s) => s.count === 0 && s.ratio === 0 && s.percentText === '0.0%')).toBe(true)
    }
  })
})
