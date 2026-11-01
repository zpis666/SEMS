// 测试辅助：从后端源码与 SQL 脚本读取枚举编码，用于断言前端常量与后端一致（任务书 UT-FE、SDS 10.5）
// 路径以 frontend/ 为基准（npm 脚本在该目录下执行）；jsdom 环境下 import.meta.url 不是 file: 地址，故不用它
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const REPO_ROOT = resolve(process.cwd(), '..')
const JAVA_ROOT = resolve(REPO_ROOT, 'backend/src/main/java/com/sems')
const SQL_V1 = resolve(REPO_ROOT, 'deploy/sql/V1__init_schema.sql')

export function readJava(relPath) {
  return readFileSync(resolve(JAVA_ROOT, relPath), 'utf8')
}

export function readV1Sql() {
  return readFileSync(SQL_V1, 'utf8')
}

// Java enum 的常量名（只取 ; 或 } 之前的常量段，忽略构造参数与字段）
export function javaEnumConstants(src, enumName) {
  const start = src.search(new RegExp(`enum\\s+${enumName}\\b`))
  if (start < 0) throw new Error(`enum ${enumName} not found`)
  const body = src.slice(src.indexOf('{', start) + 1)
  const constants = body.split(/;|\n\s*\}/)[0]
  return [...constants.matchAll(/\b([A-Z][A-Z0-9_]*)\s*(?=[(,]|\s*$)/gm)].map((m) => m[1])
}

// 形如 `public static final String X = "X";` 的常量（OrderStatus 等 final class）
export function javaStringConstants(src) {
  return [...src.matchAll(/public static final String ([A-Z_]+) = "([A-Z_]+)";/g)]
    .filter(([, name, value]) => name === value)
    .map(([, name]) => name)
}

// 字符串字面量列表（Java 双引号、SQL 单引号均支持）
export function quotedValues(inner) {
  return [...inner.matchAll(/["']([^"']+)["']/g)].map((m) => m[1])
}

// deploy/sql/V1 中某个 CHECK 约束的取值
export function sqlCheckValues(sql, constraintName) {
  const re = new RegExp(`${constraintName}\\s+CHECK \\(\\w+ IN \\(([^)]*)\\)`)
  const m = re.exec(sql)
  if (!m) throw new Error(`CHECK ${constraintName} not found`)
  return quotedValues(m[1])
}
