// 15-巡检（全部跑完后）：执行 scripts/consistency-check.sql（先 SET @max_holding=3），断言无违例行（SDS 8.6 / 数据库设计说明书 10.4）。
// 巡检是只读查询；输出写入本轮证据目录 consistency-check.txt。
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runConsistencyCheck } from './_db.mjs'

export default async function (t) {
  const { case: c, world, dir } = t

  c('API-巡检-01', '数据一致性巡检（INV-2~INV-8）：全部查询无违例行', async (ctx) => {
    const out = runConsistencyCheck()
    writeFileSync(join(dir, 'consistency-check.txt'), out === '' ? '(空输出：无违例行)\n' : `${out}\n`, 'utf8')
    const lines = out === '' ? [] : out.split('\n').filter(Boolean)
    world.consistency = { ran: true, clean: lines.length === 0, violationRows: lines.length, sample: lines.slice(0, 5) }
    ctx.expect('违例行数 = 0', 0, lines.length)
  }, { endpoint: undefined })
}
