# 把素材推到手机。
#
# 为什么不进 APK：素材 2.21GB / 496 个文件，单条目超过 2GiB 需要 ZIP64，
# 而 Android 的 libziparchive 不支持，安装器会直接拒绝。
#
# 目标目录（应用启动时按这个顺序查找，第一个有 data/index.json 的胜出）：
#   1. /sdcard/Android/data/com.eonrepeat.app/files/www/   <- 本脚本默认推这里
#   2. /sdcard/Download/elon-on-repeat/                    <- 手动拷的话放这里
#   3. APK 内置 demo
#
# 注意：Android 11 以上系统禁止通过 USB/MTP 访问 Android/data，所以手动
# 拖拽只能用第 2 个位置（Download 目录）。电脑直连推送用本脚本走第 1 个。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1 -Id lex-fridman-438-musk-2024
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1 -Serial 你的设备序列号

param(
  [string]$Id,
  [string]$Serial
)

# 用 Continue：adb push 的进度条写在 stderr，Stop 会把它当致命错误抛出来。
# 关键步骤之后显式检查 $LASTEXITCODE。
$ErrorActionPreference = 'Continue'

$root = Split-Path $PSScriptRoot -Parent

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $adb)) { throw "找不到 adb: $adb" }

$devArgs = @()
if ($Serial) { $devArgs = @('-s', $Serial) }

$devices = & $adb @devArgs devices 2>&1 | Select-String 'device$'
if (-not $devices) { throw "没有已连接的设备。手机开「USB 调试」并允许这台电脑后重试。" }

$dest = '/sdcard/Android/data/com.eonrepeat.app/files/www'

function Invoke-Adb($desc, $args) {
  Write-Host "==> $desc" -ForegroundColor Cyan
  & $adb @devArgs @args
  if ($LASTEXITCODE -ne 0) { throw "$desc 失败 (exit $LASTEXITCODE)" }
}

Invoke-Adb '创建目标目录' @('shell', 'mkdir', '-p', "$dest/data")

if ($Id) {
  $json = Join-Path $root "dist\data\$Id.json"
  $opus = Join-Path $root "dist\data\$Id.opus"
  if (-not (Test-Path $json)) { throw "找不到 $json" }

  Invoke-Adb "推送 $Id.json" @('push', $json, "$dest/data/$Id.json")
  if (Test-Path $opus) {
    Invoke-Adb "推送 $Id.opus ($([math]::Round((Get-Item $opus).Length/1MB,1))MB)" @('push', $opus, "$dest/data/$Id.opus")
  }
  # 新的场次必须同步 index.json 才会出现在列表里
  Invoke-Adb '推送 index.json' @('push', (Join-Path $root 'dist\data\index.json'), "$dest/data/index.json")
} else {
  $dataDir = Join-Path $root 'dist\data'
  if (-not (Test-Path $dataDir)) { throw "找不到 $dataDir" }

  $files = Get-ChildItem $dataDir -File
  $total = [math]::Round((($files | Measure-Object -Sum Length).Sum / 1GB), 2)
  Write-Host ''
  Write-Host "将推送 $($files.Count) 个文件，共 ${total}GB" -ForegroundColor Yellow
  Write-Host '（内容没变的文件 adb 会跳过，改一两句字幕再推只要几秒）'
  Write-Host ''

  # 只推 data/：外壳（js/css/html）在 APK 里，服务器只从 APK assets 提供，
  # 推到外部目录不会被读取。改了界面要重新 build + 安装 APK。
  Invoke-Adb "推送 data/ (${total}GB)" @('push', $dataDir, "$dest/")
}

# ---------------------------------------------------------------- 校验
Write-Host ''
Write-Host '==> 校验' -ForegroundColor Cyan
& $adb @devArgs shell "ls -l $dest/data/index.json" 2>&1
if ($LASTEXITCODE -ne 0) { throw '推送后找不到 data/index.json，应用会回落到 demo' }

& $adb @devArgs shell "du -sh $dest/data 2>/dev/null"

Write-Host ''
Write-Host '重启应用' -ForegroundColor Cyan
# 先杀进程再启动，确保重新扫描素材目录
& $adb @devArgs shell am force-stop com.eonrepeat.app 2>&1
& $adb @devArgs shell am start -n com.eonrepeat.app/.MainActivity 2>&1

Write-Host ''
Write-Host '完成。' -ForegroundColor Green
