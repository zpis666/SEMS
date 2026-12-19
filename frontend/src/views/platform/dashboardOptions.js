// 看板图表配置（PG-18，视觉规范第 5、7 节）。纯函数：颜色由调用方传入的 cv(name) 解析 CSS 变量，本文件不写色值。
import { BAG_STATUS } from '@/constants/status'
import { formatPercent } from '@/utils/format'

// 读取 :root 上的 CSS 变量（ChartPanel 的系列色同样从变量读取）
export function readCssVar(name) {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

// 袋状态对应的颜色变量。视觉规范第 5 节中 DELIVERING/TRANSFERRING 同为 primary、
// REPAIRING/LOST 同为 danger、PENDING_IN/SCRAPPED 同为 info，图表需要区分，故第二个状态改用图表序列色。
export const STATUS_COLOR_VAR = {
  PENDING_IN: '--sems-color-info',
  IDLE: '--sems-color-success',
  DELIVERING: '--sems-color-primary',
  RECYCLING: '--sems-color-warning',
  REPAIRING: '--sems-color-danger',
  TRANSFERRING: '--sems-chart-2',
  SCRAPPED: '--sems-chart-5',
  LOST: '--sems-chart-4',
}

const STATUS_ORDER = Object.keys(BAG_STATUS)

export function statusLabel(status) {
  return Object.hasOwn(BAG_STATUS, status) ? BAG_STATUS[status].label : status
}

// 订单趋势：取件 / 寄件 / 完成三条折线
export function trendOption(trend, cv) {
  const text = cv('--sems-text-secondary')
  const border = cv('--sems-border')
  const line = (name, data, color) => ({
    name,
    type: 'line',
    smooth: false,
    symbol: 'none',
    data,
    itemStyle: { color },
    lineStyle: { color, width: 2 },
  })
  return {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, textStyle: { color: text } },
    grid: { left: 8, right: 16, top: 40, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: (trend.dates ?? []).map((d) => String(d).slice(5)),
      axisLabel: { color: text, fontSize: 12 },
      axisLine: { lineStyle: { color: border } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: text, fontSize: 12 },
      splitLine: { lineStyle: { color: border } },
    },
    series: [
      line('取件', trend.pickup ?? [], cv('--sems-color-primary')),
      line('寄件', trend.send ?? [], cv('--sems-chart-2')),
      line('完成', trend.finished ?? [], cv('--sems-chart-3')),
    ],
  }
}

// 各站库存分布：按站点堆叠，段按非终态袋状态着色（终态不计，见基线 6）
export function stockOption(dist, cv) {
  const text = cv('--sems-text-secondary')
  const border = cv('--sems-border')
  const series = (dist.series ?? []).map((s) => ({
    name: statusLabel(s.status),
    type: 'bar',
    stack: 'stock',
    barMaxWidth: 36,
    emphasis: { focus: 'series' },
    itemStyle: { color: cv(STATUS_COLOR_VAR[s.status]) },
    data: s.data ?? [],
  }))
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { type: 'scroll', bottom: 0, textStyle: { color: text } },
    grid: { left: 8, right: 16, top: 16, bottom: 40, containLabel: true },
    xAxis: {
      type: 'category',
      data: dist.stations ?? [],
      axisLabel: { color: text, fontSize: 12 },
      axisLine: { lineStyle: { color: border } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: text, fontSize: 12 },
      splitLine: { lineStyle: { color: border } },
    },
    series,
  }
}

// 站点周转率：柱图，数值为比值（BigDecimal），统一以百分比显示
export function turnoverOption(list, cv) {
  const text = cv('--sems-text-secondary')
  const border = cv('--sems-border')
  return {
    tooltip: { trigger: 'axis', valueFormatter: (v) => formatPercent(v) },
    grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: list.map((item) => item.stationName),
      axisLabel: { color: text, fontSize: 12 },
      axisLine: { lineStyle: { color: border } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: text, fontSize: 12, formatter: (v) => formatPercent(v, 0) },
      splitLine: { lineStyle: { color: border } },
    },
    series: [
      {
        name: '周转率',
        type: 'bar',
        barMaxWidth: 40,
        data: list.map((item) => item.turnover),
        itemStyle: { color: cv('--sems-color-primary'), borderRadius: [4, 4, 0, 0] },
        label: { show: true, position: 'top', color: text, formatter: (p) => formatPercent(p.value) },
      },
    ],
  }
}

// 袋状态占比：环形饼图，数据取 overview.statusDistribution（8 态全部给出）。
// 图例由卡片上方的分布条（statusSegments）承担，饼图本身不再重复一列图例。
export function statusPieOption(distribution, cv) {
  const data = STATUS_ORDER.map((status) => ({
    name: statusLabel(status),
    value: Number(distribution?.[status] ?? 0),
    itemStyle: { color: cv(STATUS_COLOR_VAR[status]) },
  }))
  return {
    tooltip: { trigger: 'item', formatter: '{b}：{c} 袋（{d}%）' },
    series: [
      {
        name: '袋状态',
        type: 'pie',
        radius: ['48%', '72%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        label: { show: false },
        itemStyle: { borderWidth: 2, borderColor: cv('--sems-bg-card') },
        data,
      },
    ],
  }
}

export function pieTotal(distribution) {
  return STATUS_ORDER.reduce((sum, status) => sum + Number(distribution?.[status] ?? 0), 0)
}

// 看板"时刻"用的袋状态分布段（PG-18，视觉规范第 9.2 节）：按 8 态顺序给出数量、占比与颜色变量。
// 条的长度按 count（flex-grow）分配即按占比；零值段仍在图例中保留（置灰），便于核对 8 态齐全。
export function statusSegments(distribution) {
  const total = pieTotal(distribution)
  return STATUS_ORDER.map((status) => {
    const count = Number(distribution?.[status] ?? 0)
    const ratio = total > 0 ? count / total : 0
    return {
      status,
      label: statusLabel(status),
      count,
      ratio,
      percentText: total > 0 ? formatPercent(ratio) : '0.0%',
      colorVar: STATUS_COLOR_VAR[status],
    }
  })
}
