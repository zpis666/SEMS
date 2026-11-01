// 样式与安全静态检查（视觉规范第 8 节，NFR-USE-06）：Node 原生 fs 递归，无第三方依赖。
// 违规时输出 `文件:行: 原因` 并以非 0 退出，由 npm run lint 调用。
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const SRC = join(ROOT, 'src')
const TOKENS = join(SRC, 'styles', 'tokens.css')
const MAIN = join(SRC, 'main.js')
const SCAN_EXT = new Set(['.vue', '.js', '.mjs', '.cjs', '.css', '.html'])

// 只有令牌文件允许出现色值
const COLOR_RULES = [
  {
    re: /#[0-9a-fA-F]{3,8}\b/,
    why: '禁止十六进制色值，请改用 --sems-* 令牌（视觉规范第 1 节）',
  },
  {
    re: /\b(?:rgba?|hsla?)\(/,
    why: '禁止 rgb()/rgba()/hsl() 色值，请改用 --sems-* 令牌（视觉规范第 1 节）',
  },
]

// 全项目适用的安全规则（SDS 10.1、10.3、7.1.5）
const SAFETY_RULES = [
  { re: /v-html\b/, why: '禁止 v-html（XSS 防护，SDS 10.1）' },
  { re: /\blocalStorage\b/, why: '禁止 localStorage（登录态只用 sessionStorage，SDS 10.3、7.1.5）' },
]

// main.js 必须按序引入样式（视觉规范第 1 节：EP 基础 → 令牌 → 覆盖）
const REQUIRED_IMPORTS = ['element-plus/dist/index.css', './styles/tokens.css', './styles/element-override.css']

const problems = []
let scanned = 0

function report(file, line, why) {
  problems.push(`${relative(ROOT, file).split(sep).join('/')}:${line}: ${why}`)
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (SCAN_EXT.has(entry.name.slice(entry.name.lastIndexOf('.')))) out.push(full)
  }
  return out
}

for (const file of walk(SRC)) {
  // 测试文件里允许出现禁用词：用于断言"未使用 localStorage"等，不是生产代码
  if (file.endsWith('.test.js')) continue
  scanned += 1

  const isToken = file === TOKENS
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((text, index) => {
    const line = index + 1
    if (!isToken) {
      for (const rule of COLOR_RULES) {
        if (rule.re.test(text)) report(file, line, rule.why)
      }
    }
    for (const rule of SAFETY_RULES) {
      if (rule.re.test(text)) report(file, line, rule.why)
    }
  })
}

// main.js 样式引入顺序
{
  const src = readFileSync(MAIN, 'utf8')
  const lines = src.split(/\r?\n/)
  const positions = REQUIRED_IMPORTS.map((spec) => {
    const idx = lines.findIndex((text) => new RegExp(`^\\s*import\\s+(?:[^'"]*\\s+from\\s+)?['"]${spec.replace(/[./]/g, '\\$&')}['"]`).test(text))
    return idx
  })
  positions.forEach((idx, i) => {
    if (idx < 0) report(MAIN, 1, `main.js 必须 import '${REQUIRED_IMPORTS[i]}'（视觉规范第 8 节）`)
  })
  for (let i = 1; i < positions.length; i += 1) {
    if (positions[i - 1] >= 0 && positions[i] >= 0 && positions[i - 1] > positions[i]) {
      report(MAIN, positions[i] + 1, `样式引入顺序错误：'${REQUIRED_IMPORTS[i]}' 必须排在 '${REQUIRED_IMPORTS[i - 1]}' 之后`)
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error(p)
  console.error(`check-style: 发现 ${problems.length} 处问题（扫描 ${scanned} 个文件）`)
  process.exit(1)
}
console.log(`check-style: 通过（扫描 ${scanned} 个文件）`)
