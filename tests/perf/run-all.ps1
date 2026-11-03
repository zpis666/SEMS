#Requires -Version 7
<#
.SYNOPSIS
  T3 性能测试正式运行（阶段 B）：一组 = 同一 CPU 模式下的全部测量。PT-01c（Redis 停止）见 run-pt01c.ps1。
.DESCRIPTION
  组内顺序。站点与袋只能消耗一次，因此每段都先重新造数（prepare.mjs）：
    A1..A3  造数 → PT-01 两轮（Node，spike）→ PT-01 首轮（JMeter，borrow-spike.jmx）→ 两项核对
    B       造数 → PT-01b（Node，不在此等待对账）→ PT-02/03/04 → 常规查询 P95 → 取袋 P95
            → PT-01b 定时对账核对（等待上限自 PT-01b 结束起算 -ReconcileWaitS，默认 720 s）
  -CpuMode 2core：把 8083 的 java 进程处理器亲和性限定为逻辑核 0、1（掩码 3），组结束后恢复全部逻辑核。
  JVM 启动时仍按 16 核探测（未加 -XX:ActiveProcessorCount），因此 2core 只限制 CPU 占用，偏悲观，见 tests/perf/README.md。
  8083 实例由本脚本在缺席时启动、在场时沿用；不停止它（停止由主会话收尾时执行）。
  结果写入 tests/perf/results/<时间>-group-<模式>/（gitignore）。精选结果由人工整理到 文档/测试附件/2026-11-03/perf/。
.EXAMPLE
  .\tests\perf\run-all.ps1 -CpuMode unlimited
  .\tests\perf\run-all.ps1 -CpuMode 2core
  冒烟：.\tests\perf\run-all.ps1 -CpuMode unlimited -Users 20 -Bags 10 -Pt02Users 5 -LoadThreads 2 -LoadDuration 15 -LoadWarmupS 3 -SpikeRuns 1 -ReconcileWaitS 5
#>
param(
    [ValidateSet('unlimited', '2core')][string]$CpuMode = 'unlimited',
    [int]$Users = 500,
    [int]$Bags = 100,
    [int]$Pt02Users = 50,
    [int]$SpikeRuns = 3,
    [int]$LoadThreads = 50,
    [int]$LoadDuration = 130,
    [int]$LoadWarmupS = 10,
    [int]$ReconcileWaitS = 720,
    # prod-like 精简组：8083 须已以 dev profile 加覆盖参数启动（INFO 日志、Hikari 20、Tomcat 线程上限 200，见 tests/perf/README.md §2）。只跑 A1 的 PT-01 首轮（Node + JMeter）、read-p95、borrow-p95、PT-05
    [switch]$ProdLike
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
$env:JAVA_HOME = 'E:\tools-env\jdk-21.0.11+10'
$env:SEMS_BASE_URL = 'http://127.0.0.1:8083'
$env:SEMS_REDIS_DB = '2'
$jmeter = 'E:\tools-env\apache-jmeter-5.6.3\bin\jmeter.bat'
$dataDir = Join-Path $root 'tests\.local\perf'
# 循环型计划（read/borrow 线程组无限循环）必须关闭"每轮迭代重置 HTTP 状态"，否则每轮新建连接、耗尽 Windows 临时端口（见 README §6.11）
$keepAlive = '-Jhttpclient.reset_state_on_thread_group_iteration=false'
$pidFile = Join-Path $root 'tests\.local\backend-8083.pid'
$suffix = if ($ProdLike) { "prod-like-$CpuMode" } else { "group-$CpuMode" }
$label = if ($ProdLike) { 'prod-like 覆盖（dev profile；INFO 日志、Hikari 20、Tomcat 线程上限 200；springdoc 仍开启）· 限 2 逻辑核' }
         elseif ($CpuMode -eq '2core') { 'dev 配置（DEBUG 日志、Hikari 10）· 限 2 逻辑核' }
         else { 'dev 配置（DEBUG 日志、Hikari 10）· 不限核' }
$run = Join-Path $root ('tests\perf\results\' + (Get-Date -Format 'yyyyMMdd-HHmmss') + "-$suffix")
New-Item -ItemType Directory -Force $run | Out-Null
$logFile = Join-Path $run 'run-all.log'

function Log([string]$msg) {
    $line = "[$(Get-Date -Format 'HH:mm:ss')] $msg"
    Add-Content -Path $logFile -Value $line -Encoding utf8
    Write-Host $line
}

# 执行一步。-Expect：这些文件必须存在（JMeter 的 .bat 在失败时仍返回 0，故以产出文件为准）。-Soft：失败只记录，继续后续步骤。
function Step([string]$name, [scriptblock]$body, [string[]]$Expect = @(), [switch]$Soft) {
    $safe = ($name -replace '[^\w\u4e00-\u9fa5-]+', '_')
    $stepLog = Join-Path $run "$safe.log"
    Log "开始：$name"
    $global:LASTEXITCODE = 0
    & $body *>&1 | Out-File -FilePath $stepLog -Encoding utf8
    $code = $LASTEXITCODE
    $missing = @($Expect | Where-Object { -not (Test-Path $_) })
    if ($missing.Count -gt 0) { $code = 1 }
    $tail = (Get-Content $stepLog -Tail 2 -ErrorAction SilentlyContinue) -join ' | '
    if ($code -ne 0) {
        $why = if ($missing.Count -gt 0) { "缺少产出：$($missing -join '; ')" } else { "退出码 $code" }
        Log "未通过：$name（$why）末尾：$tail"
        if (-not $Soft) { throw "$name 失败，见 $logFile" }
    } else {
        Log "完成：$name。末尾：$tail"
    }
}

function Test-Backend {
    try { return (Invoke-RestMethod -Uri 'http://127.0.0.1:8083/api/health' -TimeoutSec 3).status -eq 'UP' } catch { return $false }
}

# ---------- 后端 8083 ----------
if (-not (Test-Backend)) {
    if ($ProdLike) { throw '8083 未就绪：prod-like 须先以 dev profile 加覆盖参数启动（见 README §2）' }
    Step '启动后端 8083' { .\scripts\run-backend.ps1 -Port 8083 -RedisDb 2 -Env @{ SEMS_RATE_LOGIN_PER_IP = '1000000'; SEMS_RATE_CAPTCHA_PER_IP = '1000000' } }
    if (-not (Test-Backend)) { throw '8083 未就绪' }
} else {
    Log '后端 8083 健康，沿用'
}
$backendPid = [int](Get-Content $pidFile)
$cores = [Environment]::ProcessorCount
$allMask = [IntPtr](([long]1 -shl $cores) - 1)
$mask = if ($CpuMode -eq '2core') { [IntPtr]3 } else { $allMask }
(Get-Process -Id $backendPid).ProcessorAffinity = $mask
Log "后端 PID $backendPid 亲和性：$CpuMode，掩码 $($mask.ToInt64())（逻辑核 $cores）"
if ($ProdLike) {
    # 生效配置核对：启动后日志应无 DEBUG 行（Hikari 池大小不在 INFO 日志中，改由 sems_app 会话数采样核对，见 README §6）
    $bl = Join-Path $root 'tests\.local\backend-8083.log'
    $debugLines = @(Select-String -Path $bl -Pattern ' DEBUG ' -ErrorAction SilentlyContinue).Count
    Log "prod-like 配置核对（启动后）：DEBUG 行 $debugLines（应为 0）"
    if ($debugLines -gt 0) { throw 'prod-like 日志级别未生效（出现 DEBUG 行），中止' }
}

# ---------- docker stats + JVM 采样（后台，每 5 s） ----------
$statsFile = Join-Path $run 'docker-stats.csv'
'time,container,cpu,mem' | Set-Content -Path $statsFile -Encoding utf8
$sampler = Start-Job -ArgumentList $statsFile, $backendPid -ScriptBlock {
    param($f, $jpid)
    while ($true) {
        $t = Get-Date -Format 'HH:mm:ss'
        docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' sems-v1-mysql sems-v1-redis 2>$null |
            ForEach-Object { Add-Content -Path $f -Value "$t,$_" }
        $p = Get-Process -Id $jpid -ErrorAction SilentlyContinue
        if ($p) { Add-Content -Path $f -Value "$t,sems-backend-java,threads=$($p.Threads.Count),rss=$([int]($p.WorkingSet64/1MB))MiB" }
        Start-Sleep -Seconds 5
    }
}


# ---------- prod-like：采样 sems_app 的 MySQL 会话数（后端连接池的实际占用，用于核对 Hikari 池大小，见 README） ----------
$connJob = $null
if ($ProdLike) {
    $connFile = Join-Path $run 'db-connections.csv'
    'time,sems_app_sessions' | Set-Content -Path $connFile -Encoding utf8
    $pwApp = ((Get-Content (Join-Path $root 'deploy\docker\.env')) | Where-Object { $_ -match '^SEMS_APP_DB_PASSWORD=' } | Select-Object -First 1) -replace '^SEMS_APP_DB_PASSWORD=', ''
    $connJob = Start-Job -ArgumentList $connFile, $pwApp.Trim() -ScriptBlock {
        param($f, $pw)
        $env:MYSQL_PWD = $pw
        while ($true) {
            $t = Get-Date -Format 'HH:mm:ss'
            $n = docker exec -e MYSQL_PWD sems-v1-mysql mysql -usems_app sems -N -B -e "SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE USER='sems_app'" 2>$null
            Add-Content -Path $f -Value "$t,$n"
            Start-Sleep -Seconds 1
        }
    }
    Log '已启动 sems_app 会话数采样（每秒）'
}

try {
    # ---------- A：PT-01 首轮（Node 两轮 + JMeter 首轮） × SpikeRuns ----------
    $spikeCount = if ($ProdLike) { 1 } else { $SpikeRuns }
    for ($k = 1; $k -le $spikeCount; $k++) {
        $cyc = Join-Path $run "A$k-spike"
        New-Item -ItemType Directory -Force $cyc | Out-Null
        Step "A$k 造数" { node tests\perf\prepare.mjs --users $Users --bags $Bags --pt02-users $Pt02Users } -Expect (Join-Path $dataDir 'context.json')
        Step "A$k PT-01 两轮（Node）" { node tests\perf\pt01-two-round.mjs --variant spike --run $cyc } -Expect (Join-Path $cyc 'pt01-spike.json') -Soft
        $jdir = Join-Path $cyc 'jmeter'
        New-Item -ItemType Directory -Force $jdir | Out-Null
        Step "A$k PT-01 首轮（JMeter）" {
            & $jmeter -n -t tests\perf\borrow-spike.jmx -l "$jdir\spike.jtl" -j "$jdir\jmeter.log" -e -o "$jdir\report" `
                "-Jthreads=$Users" -Jramp=0 "-JdataDir=$dataDir" -Jport=8083 -Jsample_variables=bizCode
        } -Expect "$jdir\spike.jtl", "$jdir\report\statistics.json" -Soft
        Step "A$k PT-01 首轮（JMeter）结果核对" {
            node tests\perf\spike-check.mjs --mode spike --jtl "$jdir\spike.jtl" --station jmeter --out "$jdir\spike-check.json"
        } -Expect "$jdir\spike-check.json" -Soft
        Step "A$k JMeter 首轮 P95 重算" { node tests\perf\p95.mjs "$jdir\spike.jtl" --json "$jdir\p95.json" } -Expect "$jdir\p95.json" -Soft
    }

    # ---------- B：PT-01b、PT-02/03/04、常规查询、取袋 ----------
    if ($ProdLike) {
        # 精简组：read/borrow 复用 A1 的造数（令牌与袋相同，PT-01 首轮只改变袋的持有，不影响这两段的断言）
        $cb = Join-Path $run 'A1-spike'
    } else {
        $cb = Join-Path $run 'B-group'
        New-Item -ItemType Directory -Force $cb | Out-Null
        Step 'B 造数' { node tests\perf\prepare.mjs --users $Users --bags $Bags --pt02-users $Pt02Users } -Expect (Join-Path $dataDir 'context.json')
        Step 'PT-01b 两轮（Node，不在此等待对账）' { node tests\perf\pt01-two-round.mjs --variant 01b --run $cb } -Expect (Join-Path $cb 'pt01-01b.json') -Soft
        Step 'PT-02/03/04 并发场景' { node tests\perf\pt-concurrency.mjs --run $cb } -Expect (Join-Path $cb 'pt-concurrency.json') -Soft
    }

    $rdir = Join-Path $cb 'read'
    New-Item -ItemType Directory -Force $rdir | Out-Null
    Step '常规查询 read-p95（JMeter）' {
        & $jmeter -n -t tests\perf\read-p95.jmx -l "$rdir\read.jtl" -j "$rdir\jmeter.log" `
            "-Jthreads=$LoadThreads" "-Jduration=$LoadDuration" -Jramp=5 "-JdataDir=$dataDir" -Jport=8083 $keepAlive
    } -Expect "$rdir\read.jtl" -Soft
    Step '常规查询 P95 重算（剔除预热）' {
        node tests\perf\p95.mjs "$rdir\read.jtl" --warmup-s $LoadWarmupS --json "$rdir\p95.json" --write-filtered "$rdir\filtered.jtl"
    } -Expect "$rdir\p95.json" -Soft
    Step '常规查询 JMeter 报告（已剔除预热）' { & $jmeter -g "$rdir\filtered.jtl" -o "$rdir\report" -j "$rdir\jmeter-report.log" } -Expect "$rdir\report\statistics.json" -Soft

    $bdir = Join-Path $cb 'borrow'
    New-Item -ItemType Directory -Force $bdir | Out-Null
    Step '取袋 borrow-p95（JMeter，取袋-撤回循环）' {
        & $jmeter -n -t tests\perf\borrow-p95.jmx -l "$bdir\borrow.jtl" -j "$bdir\jmeter.log" `
            "-Jthreads=$LoadThreads" "-Jduration=$LoadDuration" -Jramp=5 "-JdataDir=$dataDir" -Jport=8083 $keepAlive -Jsample_variables=bizCode
    } -Expect "$bdir\borrow.jtl" -Soft
    Step '取袋 P95 重算（剔除预热）' {
        node tests\perf\p95.mjs "$bdir\borrow.jtl" --warmup-s $LoadWarmupS --json "$bdir\p95.json" --write-filtered "$bdir\filtered.jtl"
    } -Expect "$bdir\p95.json" -Soft
    Step '取袋 JMeter 报告（已剔除预热）' { & $jmeter -g "$bdir\filtered.jtl" -o "$bdir\report" -j "$bdir\jmeter-report.log" -Jsample_variables=bizCode } -Expect "$bdir\report\statistics.json" -Soft
    Step '取袋 结果核对（全部成功、撤回后 IDLE）' {
        node tests\perf\spike-check.mjs --mode borrow --jtl "$bdir\borrow.jtl" --station borrow --out "$bdir\borrow-check.json"
    } -Expect "$bdir\borrow-check.json" -Soft

    # PT-01b 定时对账：自 PT-01b 结束起最多等 ReconcileWaitS 秒（本段放在最后，期间已有 read/borrow 约数分钟，等待缩短）
    if ($ProdLike) {
        # PT-05：回收与确认遗失并发（每轮新造一套，夹具直改库，见 pt05-recycle-lost.mjs）。只在 prod 同款组跑一遍
        $t5 = Join-Path $run 'pt05'
        New-Item -ItemType Directory -Force $t5 | Out-Null
        Step 'PT-05 回收与确认遗失并发（30 轮）' { node tests\perf\pt05-recycle-lost.mjs --rounds 30 --run $t5 } -Expect (Join-Path $t5 'pt05.json') -Soft
    }
    if (-not $ProdLike) {
        Step 'PT-01b 定时对账核对' { node tests\perf\pt01b-reconcile.mjs --run $cb --wait-s $ReconcileWaitS } -Expect (Join-Path $cb 'pt01b-reconcile.json') -Soft
    }
}
finally {
    Stop-Job $sampler -ErrorAction SilentlyContinue
    Remove-Job $sampler -Force -ErrorAction SilentlyContinue
    if ($connJob) {
        Stop-Job $connJob -ErrorAction SilentlyContinue
        Remove-Job $connJob -Force -ErrorAction SilentlyContinue
    }
    if (Get-Process -Id $backendPid -ErrorAction SilentlyContinue) {
        (Get-Process -Id $backendPid).ProcessorAffinity = $allMask
        Log "后端 PID $backendPid 亲和性已恢复为全部逻辑核"
    }
    Log '采样已停止'
}

Step '汇总 summary.md' { node tests\perf\summarize.mjs $run --cpu-mode $CpuMode --label $label } -Expect (Join-Path $run 'summary.md') -Soft
Log "结束。结果目录：$run"
