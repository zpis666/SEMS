#Requires -Version 7
<#
.SYNOPSIS
  PT-01c：Redis 停止后的首轮（500 并发，无库存闸门）。本脚本是唯一会停止 sems-v1-redis 的步骤。
.DESCRIPTION
  顺序：
    1. 造数（Redis 在线；令牌此时取得，Redis 停止后登录会 5000）
    2. pre：记录站点 IDLE、Redis 库存与 8083 日志偏移量（Redis 在线）
    3. docker stop sems-v1-redis
    4. burst：先断言 Redis 不可达，再 500 并发首轮（只用 HTTP 与 sems_app 的只读 SQL）
    5. docker start sems-v1-redis，等待 healthy（finally 中执行，即使 burst 失败也会恢复）
    6. verify：PING=PONG、验证码接口（经 Redis）、DB 终态、一致性巡检、停止期间日志统计
  只操作容器 sems-v1-redis；不触碰 sems-v1-mysql，也不触碰旧版 sems-mysql / sems-redis。
  亲和性恢复为全部逻辑核（本脚本在 2core 组之后运行时也适用）。
.EXAMPLE
  .\tests\perf\run-pt01c.ps1
#>
param(
    [int]$Users = 500,
    [int]$Bags = 100,
    [int]$Pt02Users = 50,
    # 与 prod-like 组一致：8083 限 2 逻辑核（2core）；unlimited 仅用于对照
    [ValidateSet('unlimited', '2core')][string]$CpuMode = '2core'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
$env:JAVA_HOME = 'E:\tools-env\jdk-21.0.11+10'
$env:SEMS_BASE_URL = 'http://127.0.0.1:8083'
$env:SEMS_REDIS_DB = '2'
$redis = 'sems-v1-redis'
$run = Join-Path $root ('tests\perf\results\' + (Get-Date -Format 'yyyyMMdd-HHmmss') + "-prod-like-$CpuMode-pt01c")
New-Item -ItemType Directory -Force $run | Out-Null
$logFile = Join-Path $run 'run-pt01c.log'

function Log([string]$msg) {
    $line = "[$(Get-Date -Format 'HH:mm:ss')] $msg"
    Add-Content -Path $logFile -Value $line -Encoding utf8
    Write-Host $line
}

$backendPidFile = Join-Path $root 'tests\.local\backend-8083.pid'
$backendOk = $false
try { $backendOk = (Invoke-RestMethod -Uri 'http://127.0.0.1:8083/api/health' -TimeoutSec 3).status -eq 'UP' } catch { }
if (-not $backendOk) { throw '8083 未就绪，请先运行 run-all.ps1 或启动实例' }
$backendPid = [int](Get-Content $backendPidFile)
$allMask = [IntPtr](([long]1 -shl [Environment]::ProcessorCount) - 1)
$mask = if ($CpuMode -eq '2core') { [IntPtr]3 } else { $allMask }
(Get-Process -Id $backendPid).ProcessorAffinity = $mask
Log "后端 PID $backendPid 亲和性：$CpuMode，掩码 $($mask.ToInt64())"

Log '造数（Redis 在线）'
node tests\perf\prepare.mjs --users $Users --bags $Bags --pt02-users $Pt02Users *>&1 | Out-File (Join-Path $run 'prepare.log') -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw "造数失败，见 $(Join-Path $run 'prepare.log')" }

Log 'pre：记录基线（Redis 在线）'
node tests\perf\pt01c.mjs --phase pre --run $run *>&1 | Out-File (Join-Path $run 'pt01c-pre.log') -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw 'pre 未通过，未停止 Redis' }

Log "docker stop $redis"
docker stop $redis *>&1 | Out-File (Join-Path $run 'docker-stop.log') -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw "docker stop 失败，见 docker-stop.log" }

$burstCode = -1
$dockerStartCode = -1
$healthCheckCode = 1
$health = ''
try {
    try {
        node tests\perf\pt01c.mjs --phase burst --run $run *>&1 | Out-File (Join-Path $run 'pt01c-burst.log') -Encoding utf8
        $burstCode = $LASTEXITCODE
        if ($null -eq $burstCode) { $burstCode = 1 }
    } catch {
        $burstCode = if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 }
        Log "burst 执行异常：$($_.Exception.Message)"
    }
    Log "burst 退出码 $burstCode"
}
finally {
    try {
        docker start $redis *>&1 | Out-File (Join-Path $run 'docker-start.log') -Encoding utf8
        $dockerStartCode = $LASTEXITCODE
        if ($null -eq $dockerStartCode) { $dockerStartCode = 1 }
    } catch {
        $dockerStartCode = if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 }
        Log "docker start $redis 调用异常：$($_.Exception.Message)"
    }
    Log "docker start $redis 退出码 $dockerStartCode"
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $health = [string](docker inspect --format '{{.State.Health.Status}}' $redis 2>$null)
            $inspectCode = $LASTEXITCODE
        } catch {
            $health = ''
            $inspectCode = 1
        }
        if ($inspectCode -eq 0 -and $health -eq 'healthy') {
            $healthCheckCode = 0
            break
        }
        Start-Sleep -Seconds 2
    }
    Log "容器 $redis 健康状态：$health（检查退出码 $healthCheckCode）"
}

Log 'verify：PING、验证码接口、DB 终态、一致性巡检'
$verifyCode = -1
try {
    node tests\perf\pt01c.mjs --phase verify --run $run *>&1 | Out-File (Join-Path $run 'pt01c-verify.log') -Encoding utf8
    $verifyCode = $LASTEXITCODE
    if ($null -eq $verifyCode) { $verifyCode = 1 }
} catch {
    $verifyCode = if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 }
    Log "verify 执行异常：$($_.Exception.Message)"
}
Log "verify 退出码 $verifyCode；结果：$(Join-Path $run 'pt01c.json')"

$summarizeCode = -1
try {
    node tests\perf\summarize.mjs $run --cpu-mode $CpuMode --label 'prod-like 覆盖（dev profile；INFO 日志、Hikari 20、Tomcat 线程上限 200；springdoc 仍开启）· 限 2 逻辑核' *>&1 |
        Out-File (Join-Path $run 'summarize.log') -Encoding utf8
    $summarizeCode = $LASTEXITCODE
    if ($null -eq $summarizeCode) { $summarizeCode = 1 }
} catch {
    $summarizeCode = if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 }
    Log "summarize 执行异常：$($_.Exception.Message)"
}
Log "summarize 退出码 $summarizeCode；汇总：$(Join-Path $run 'summary.md')"

$overallCode = if (
    $burstCode -ne 0 -or $verifyCode -ne 0 -or $summarizeCode -ne 0 -or
    $dockerStartCode -ne 0 -or $healthCheckCode -ne 0
) { 1 } else { 0 }
Log "V4 阶段退出码：burst=$burstCode verify=$verifyCode summarize=$summarizeCode dockerStart=$dockerStartCode redisHealth=$healthCheckCode overall=$overallCode"
if ($overallCode -ne 0) {
    throw "PT-01c 未通过；失败证据保留于 $run（burst=$burstCode，verify=$verifyCode，summarize=$summarizeCode，dockerStart=$dockerStartCode，redisHealth=$healthCheckCode）"
}
