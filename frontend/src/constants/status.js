import {
  AlarmClock,
  Box,
  CircleCheck,
  CircleClose,
  Clock,
  Delete,
  Finished,
  Promotion,
  Refresh,
  RefreshLeft,
  Switch,
  Tools,
  Van,
  WarningFilled,
} from '@element-plus/icons-vue'

// 袋状态与订单状态的中文名、标签类型、图标（唯一定义，SDS 10.5）
// 编码与后端 statemachine/BagStatus、order/rules/OrderStatus 一致（基线 4.1、4.2）
// 标签同时显示图标与文字，不只靠颜色区分（UI-04，视觉规范第 5 节）
export const BAG_STATUS = {
  PENDING_IN: { label: '待入库', type: 'info', icon: Box },
  IDLE: { label: '空闲', type: 'success', icon: CircleCheck },
  DELIVERING: { label: '配送中', type: 'primary', icon: Van },
  RECYCLING: { label: '回收消毒中', type: 'warning', icon: Refresh },
  REPAIRING: { label: '维修中', type: 'danger', icon: Tools },
  TRANSFERRING: { label: '调拨在途', type: 'primary', icon: Switch },
  SCRAPPED: { label: '报废', type: 'info', icon: Delete },
  LOST: { label: '丢失', type: 'danger', icon: WarningFilled },
}

export const ORDER_STATUS = {
  PENDING_USE: { label: '待启用', type: 'warning', icon: Clock },
  IN_USE: { label: '使用中', type: 'primary', icon: Promotion },
  RETURNING: { label: '回收在途', type: 'primary', icon: RefreshLeft },
  FINISHED: { label: '已完成', type: 'success', icon: Finished },
  CANCELLED: { label: '已取消', type: 'info', icon: CircleClose },
  LOST: { label: '已遗失', type: 'danger', icon: WarningFilled },
}

// 逾期是订单上的标记（overdue_flag），不是状态（基线 4.2），订单行另加此小标签
export const OVERDUE_TAG = { label: '逾期', type: 'danger', icon: AlarmClock }

// 筛选下拉用的 [{value, label}]
export const bagStatusOptions = Object.entries(BAG_STATUS).map(([value, { label }]) => ({ value, label }))
export const orderStatusOptions = Object.entries(ORDER_STATUS).map(([value, { label }]) => ({ value, label }))
