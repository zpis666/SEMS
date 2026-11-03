// 依赖漏洞扫描备选方案（任务书 T5 第 4 条）：OWASP Dependency-Check 无 NVD API Key 时无法在时限内完成，
// 改用 OSV.dev 的 Maven 生态批量查询。门槛与 OWASP 一致：任一漏洞 CVSS >= 9 时退出码为 1。
//
// 用法（PowerShell，仓库根目录执行）：
//   node tests\supply-chain\osv-scan.mjs --deps tests\.local\t5-deps-runtime.txt --out tests\evidence\baseline\<ts>\osv-scan.json
// --deps 为 `mvnw dependency:list -DincludeScope=runtime -DoutputFile=...` 的输出（每行 group:artifact:type:version:scope）。
// 退出码：0 扫描完成且无 CVSS>=9；1 扫描完成但存在 CVSS>=9；2 查询失败（未完成）。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OSV = 'https://api.osv.dev';
const GATE = 9;

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  return o;
}

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

// dependency:list 行格式：   group:artifact:type:version:scope -- module ...
function parseDeps(text) {
  const seen = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s+([^:\s]+):([^:\s]+):([^:\s]+):([^:\s]+):([^:\s]+)/);
    if (!m) continue;
    const [, group, artifact, type, version, scope] = m;
    const key = `${group}:${artifact}:${version}`;
    if (!seen.has(key)) seen.set(key, { group, artifact, type, version, scope });
  }
  return [...seen.values()];
}

async function post(url, body) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) return r.json();
      if (![429, 500, 502, 503, 504].includes(r.status) || attempt >= 5) throw new Error(`HTTP ${r.status} ${url}`);
    } catch (e) {
      if (attempt >= 5) throw e;
    }
    await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt));
  }
}

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
      if (![429, 500, 502, 503, 504].includes(r.status) || attempt >= 5) throw new Error(`HTTP ${r.status} ${url}`);
    } catch (e) {
      if (attempt >= 5) throw e;
    }
    await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt));
  }
}

// CVSS 3.0/3.1 基础分（按规范公式计算，不依赖外部库）
function cvss3Base(vec) {
  if (!/^CVSS:3\.[01]\//.test(vec)) return null;
  const p = Object.fromEntries(vec.split('/').slice(1).map((s) => s.split(':')));
  const changed = p.S === 'C';
  const AV = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[p.AV];
  const AC = { L: 0.77, H: 0.44 }[p.AC];
  const PR = { N: 0.85, L: changed ? 0.68 : 0.62, H: changed ? 0.5 : 0.27 }[p.PR];
  const UI = { N: 0.85, R: 0.62 }[p.UI];
  const cia = (v) => ({ H: 0.56, L: 0.22, N: 0 })[v];
  const [C, I, A] = [cia(p.C), cia(p.I), cia(p.A)];
  if ([AV, AC, PR, UI, C, I, A].some((v) => v === undefined)) return null;
  const iss = 1 - (1 - C) * (1 - I) * (1 - A);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  const expl = 8.22 * AV * AC * PR * UI;
  if (impact <= 0) return 0;
  const roundUp = (x) => {
    const i = Math.round(x * 100000);
    return i % 10000 === 0 ? i / 100000 : (Math.floor(i / 10000) + 1) / 10;
  };
  return roundUp(Math.min(changed ? 1.08 * (impact + expl) : impact + expl, 10));
}

const level = (s) => (s === 0 ? 'NONE' : s < 4 ? 'LOW' : s < 7 ? 'MEDIUM' : s < 9 ? 'HIGH' : 'CRITICAL');
const GHSA = { CRITICAL: 'CRITICAL', HIGH: 'HIGH', MODERATE: 'MEDIUM', MEDIUM: 'MEDIUM', LOW: 'LOW' };

function summarizeVuln(v, pkgName) {
  const cvssV3 = (v.severity || []).find((s) => s.type === 'CVSS_V3');
  const cvssV4 = (v.severity || []).find((s) => s.type === 'CVSS_V4');
  let score = cvssV3 ? cvss3Base(cvssV3.score) : null;
  let severity;
  let source;
  if (score !== null) { severity = level(score); source = 'CVSS_V3 vector (computed)'; }
  else if (v.database_specific?.severity && GHSA[v.database_specific.severity]) { severity = GHSA[v.database_specific.severity]; source = 'database_specific.severity'; }
  else { severity = 'UNKNOWN'; source = cvssV4 ? 'CVSS_V4 only (not scored here)' : 'none'; }
  const fixed = new Set();
  const ranges = [];
  for (const a of v.affected || []) {
    if (a.package?.name !== pkgName || a.package?.ecosystem !== 'Maven') continue;
    for (const r of a.ranges || []) {
      const ev = r.events || [];
      ranges.push(ev.map((e) => Object.entries(e).map(([k, val]) => `${k} ${val}`).join(' ')).join(' | '));
      for (const e of ev) if (e.fixed) fixed.add(e.fixed);
    }
  }
  return {
    id: v.id,
    aliases: v.aliases || [],
    severity,
    cvssV3Score: score,
    cvssV3Vector: cvssV3?.score ?? null,
    cvssV4Vector: cvssV4?.score ?? null,
    severitySource: source,
    summary: (v.summary || (v.details || '').split('\n')[0] || '').slice(0, 200),
    fixedIn: [...fixed],
    affectedRanges: ranges,
    published: v.published ?? null,
    modified: v.modified ?? null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const depsPath = resolve(args.deps || 'tests/.local/t5-deps-runtime.txt');
  const outPath = resolve(args.out || `tests/evidence/baseline/${stamp()}/osv-scan.json`);
  const deps = parseDeps(readFileSync(depsPath, 'utf8'));
  if (deps.length === 0) throw new Error(`no dependency lines parsed from ${depsPath}`);

  const queries = deps.map((d) => ({ package: { name: `${d.group}:${d.artifact}`, ecosystem: 'Maven' }, version: d.version }));
  const batch = await post(`${OSV}/v1/querybatch`, { queries });
  const hits = batch.results.map((r) => (r.vulns || []).map((v) => v.id));
  // 单个依赖漏洞超过一页时，按 next_page_token 继续查询
  for (let i = 0; i < batch.results.length; i++) {
    let token = batch.results[i].next_page_token;
    while (token) {
      const more = await post(`${OSV}/v1/query`, { ...queries[i], page_token: token });
      hits[i].push(...(more.vulns || []).map((v) => v.id));
      token = more.next_page_token;
    }
  }

  const ids = [...new Set(hits.flat())];
  const details = new Map();
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      details.set(id, await get(`${OSV}/v1/vulns/${encodeURIComponent(id)}`));
    }
  }));

  const vulnerable = [];
  const bySeverity = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };
  let maxScore = null;
  deps.forEach((d, i) => {
    if (hits[i].length === 0) return;
    const name = `${d.group}:${d.artifact}`;
    const list = hits[i].map((id) => summarizeVuln(details.get(id), name));
    for (const v of list) {
      bySeverity[v.severity] = (bySeverity[v.severity] ?? 0) + 1;
      if (v.cvssV3Score !== null && (maxScore === null || v.cvssV3Score > maxScore)) maxScore = v.cvssV3Score;
    }
    vulnerable.push({ coord: `${name}:${d.version}`, scope: d.scope, vulns: list });
  });

  const gateHits = vulnerable.flatMap((d) => d.vulns.filter((v) => (v.cvssV3Score ?? -1) >= GATE || v.severity === 'CRITICAL').map((v) => `${d.coord} ${v.id}`));
  const report = {
    generatedAt: new Date().toISOString(),
    source: `${OSV}/v1/querybatch (+ /v1/vulns/{id})`,
    ecosystem: 'Maven',
    depsFile: depsPath.split(/[\\/]/).pop(),
    dependencyCount: deps.length,
    vulnerableDependencyCount: vulnerable.length,
    uniqueVulnerabilityIds: ids.length,
    bySeverity,
    maxCvssV3: maxScore,
    gate: { cvss: GATE, hits: gateHits },
    dependencies: vulnerable,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`deps=${deps.length} vulnerable_deps=${vulnerable.length} unique_vuln_ids=${ids.length} max_cvss_v3=${maxScore}`);
  console.log(`by_severity=${JSON.stringify(bySeverity)}`);
  for (const d of vulnerable) {
    for (const v of d.vulns) {
      console.log(`${d.coord} | ${v.id} | ${v.severity}${v.cvssV3Score !== null ? ` (${v.cvssV3Score})` : ''} | fixed=${v.fixedIn.join(',') || '-'} | scope=${d.scope}`);
    }
  }
  console.log(`gate(CVSS>=${GATE}) hits=${gateHits.length}`);
  console.log(`wrote ${outPath}`);
  process.exitCode = gateHits.length > 0 ? 1 : 0;
}

main().catch((e) => {
  console.error(`osv-scan failed: ${e.message}`);
  process.exitCode = 2;
});
