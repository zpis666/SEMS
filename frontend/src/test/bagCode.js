// 测试用袋码生成：按基线 10.1 的校验位规则算出合法袋码（不依赖真实库中的袋）
import { checkChar } from '@/utils/bagCode'

export function makeBagCode(spec = 'L', yymm = '2609', serial = '00001') {
  return `SJB-${spec}-${yymm}-${serial}-${checkChar(spec + yymm + serial)}`
}
