#Requires -Version 7
<#
.SYNOPSIS
  以 dev profile 在后台启动已打包的后端 jar（可同时起多个实例做隔离测试），或停止实例。
.DESCRIPTION
  数据源、Redis、JWT 密钥取自 deploy/docker/.env（经 dev-env.ps1）。JDK 21 取 JAVA_HOME，缺省 E:\tools-env\jdk-21.0.11+10。
  日志与 PID 写入 tests/.local/（gitignore）。
.EXAMPLE
  .\scripts\run-backend.ps1                                  # 8080，Redis 库 0
  .\scripts\run-backend.ps1 -Port 8082 -RedisDb 1            # 第二实例，限流计数与验证码与主实例隔离
  .\scripts\run-backend.ps1 -Port 8083 -RedisDb 2 -Env @{ SEMS_RATE_LOGIN_PER_IP='100000'; SEMS_RATE_CAPTCHA_PER_IP='100000' }
  .\scripts\run-backend.ps1 -Port 8082 -Stop
#>
param(
    [int]$Port = 8080,
    [int]$RedisDb = 0,
    [string]$Jar = 'backend\target-run\sems-backend-1.1.0.jar',
    [hashtable]$Env = @{},
    [switch]$Stop
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $root 'tests\.local'
New-Item -ItemType Directory -Force $local | Out-Null
$pidFile = Join-Path $local "backend-$Port.pid"

if ($Stop) {
    if (Test-Path $pidFile) {
        $procId = [int](Get-Content $pidFile)
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        Remove-Item $pidFile
        Write-Host "已停止 $Port（PID $procId）"
    } else { Write-Host "没有记录 $Port 的 PID 文件" }
    return
}

if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'E:\tools-env\jdk-21.0.11+10' }
. (Join-Path $PSScriptRoot 'dev-env.ps1')
$env:SERVER_PORT = "$Port"
$env:SPRING_DATA_REDIS_DATABASE = "$RedisDb"
foreach ($k in $Env.Keys) { Set-Item -Path "Env:$k" -Value $Env[$k] }

$jarPath = Join-Path $root $Jar
if (-not (Test-Path $jarPath)) { throw "找不到 $jarPath，先构建：cd backend; .\mvnw.cmd -DskipTests `"-Dsems.build.dir=target-run`" clean package" }
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
$log = Join-Path $local "backend-$Port.log"
$p = Start-Process -FilePath $java -ArgumentList @('-Xms256m', '-Xmx1g', '-Duser.timezone=Asia/Shanghai', '-jar', $jarPath, '--spring.profiles.active=dev') `
    -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
Set-Content -Path $pidFile -Value $p.Id

for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 2
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3
        if ($h.status -eq 'UP') { Write-Host "后端已就绪：http://127.0.0.1:$Port（PID $($p.Id)，Redis 库 $RedisDb，日志 tests/.local/backend-$Port.log）" -ForegroundColor Green; return }
    } catch { }
    if ($p.HasExited) { throw "后端启动失败（退出码 $($p.ExitCode)），见 $log 与 $log.err" }
}
throw "120 秒内未就绪，见 $log"
