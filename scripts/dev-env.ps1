#Requires -Version 7
<#
.SYNOPSIS
  把 deploy/docker/.env 导出为后端 dev 运行所需的环境变量（只作用于当前 pwsh 会话）。
.DESCRIPTION
  必须点引用执行：  . .\scripts\dev-env.ps1
  之后在同一会话中：cd backend; .\mvnw.cmd spring-boot:run -Dspring-boot.run.profiles=dev
  Docker 与后端共用同一个 .env，改端口或口令只需改一处（旧版教训：Compose .env 不传给后端）。
  JWT 密钥只经环境变量提供，不写入 application-dev.yml（SDS 11.3）。
  本脚本会被点引用进当前会话，因此不引用 _common.ps1，避免改动会话的 $ErrorActionPreference。
#>
if ($MyInvocation.InvocationName -ne '.') {
    Write-Host '请用点引用执行：. .\scripts\dev-env.ps1（直接运行时变量不会保留到当前会话）' -ForegroundColor Yellow
    return
}

$semsEnvFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'deploy/docker/.env'
if (-not (Test-Path -LiteralPath $semsEnvFile)) {
    Write-Host '缺少 deploy/docker/.env，请先运行 .\scripts\db-up.ps1' -ForegroundColor Red
    return
}
$semsDotEnv = @{}
foreach ($line in Get-Content -LiteralPath $semsEnvFile -Encoding utf8) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=(.*)$') { $semsDotEnv[$Matches[1]] = $Matches[2].Trim() }
}

$semsVars = [ordered]@{
    SPRING_PROFILES_ACTIVE     = 'dev'
    SPRING_DATASOURCE_URL      = "jdbc:mysql://127.0.0.1:$($semsDotEnv.MYSQL_PORT)/sems?serverTimezone=Asia/Shanghai&characterEncoding=utf8&useSSL=false&allowPublicKeyRetrieval=true"
    SPRING_DATASOURCE_USERNAME = 'sems_app'
    SPRING_DATASOURCE_PASSWORD = $semsDotEnv.SEMS_APP_DB_PASSWORD
    SPRING_DATA_REDIS_HOST     = '127.0.0.1'
    SPRING_DATA_REDIS_PORT     = $semsDotEnv.REDIS_PORT
    SPRING_DATA_REDIS_PASSWORD = $semsDotEnv.REDIS_PASSWORD
    SEMS_JWT_SECRET            = $semsDotEnv.SEMS_JWT_SECRET
    SEMS_QRCODE_BASE_URL       = $semsDotEnv.SEMS_QRCODE_BASE_URL
}
foreach ($k in $semsVars.Keys) { Set-Item -Path "Env:$k" -Value $semsVars[$k] }

# JDK 21 优先于 PATH 中的 Java 8（CLAUDE.md 本机环境）
if ($env:JAVA_HOME) {
    $semsJavaBin = Join-Path $env:JAVA_HOME 'bin'
    if (($env:PATH -split ';')[0] -ne $semsJavaBin) { $env:PATH = "$semsJavaBin;$env:PATH" }
}

Write-Host "    已为当前会话设置：$($semsVars.Keys -join ', ')" -ForegroundColor Green
Write-Host "    数据源 127.0.0.1:$($semsDotEnv.MYSQL_PORT)/sems（sems_app），Redis 127.0.0.1:$($semsDotEnv.REDIS_PORT)；PATH 首个 java 指向 JAVA_HOME" -ForegroundColor Green
Remove-Variable semsEnvFile, semsDotEnv, semsVars, semsJavaBin -ErrorAction SilentlyContinue
