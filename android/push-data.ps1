# 把素材推到手机。
#
# 为什么不进 APK：素材 2.21GB / 496 个文件，单条目超过 2GiB 需要 ZIP64，
# 而 Android 的 libziparchive 不支持，安装器会直接拒绝。
#
# 两条通路，脚本自己选：
#
#   adb   —— 手机开了「USB 调试」时优先用。可以覆盖、可以删文件，
#            内容没变的文件 adb 会自己跳过，反复推送只要几秒。
#
#   MTP   —— 没开 adb 时的退路，走 Windows 的「此电脑」里那个盘符。
#            ！！MTP 只能新建，不能覆盖、不能删除 ！！
#            （实测：同名文件 CopyHere 会静默失败，文件还是旧的；
#              SHFileOperation / IFileOperation 删不动 MTP 文件。）
#            所以 MTP 模式下已存在的文件一律跳过，改动过的场次需要
#            先在手机文件管理器里删掉旧的再推。
#
# 目标目录（应用启动时按这个顺序查找，第一个有 data/index.json 的胜出）：
#   1. /sdcard/Android/data/com.eonrepeat.app/files/www/   <- adb 推这里
#   2. /sdcard/Download/elon-on-repeat/                    <- MTP 推这里
#   3. APK 内置 demo
#
#   注：/sdcard 就是 MTP 里的「内部共享存储空间」，同一块存储，只是叫法不同。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1 -Id lex-fridman-438-musk-2024
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1 -Backend mtp
#   powershell -ExecutionPolicy Bypass -File android\push-data.ps1 -Id xxx -Verify   # 推完读回比对

param(
    [string]$Id,
    [string]$Serial,
    # auto / adb / mtp
    [ValidateSet('auto', 'adb', 'mtp')]
    [string]$Backend = 'auto',
    # MTP 目标：appdata = Android/data/.../files/www ；download = Download/elon-on-repeat
    [ValidateSet('appdata', 'download')]
    [string]$Target = 'appdata',
    # 推一个场次后读回本地比对（慢，但能确认文件真的完整）
    [switch]$Verify
)

$ErrorActionPreference = 'Continue'

$root = Split-Path $PSScriptRoot -Parent
$dataDir = Join-Path $root 'dist\data'

if (-not (Test-Path $dataDir)) { throw "找不到 $dataDir，先跑 npm run data / npm run audio" }

# ================================================================ 选通路
function Test-Adb {
    $adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
    if (-not (Test-Path $adb)) { return $null }
    $args = @()
    if ($Serial) { $args = @('-s', $Serial) }
    try {
        $out = & $adb @args devices 2>&1
        if ($out | Select-String 'device$') { return (Get-Command $adb).Source }
    } catch { }
    return $null
}

$adb = $null
if ($Backend -ne 'mtp') { $adb = Test-Adb }
if ($Backend -eq 'adb' -and -not $adb) {
    throw "指定了 -Backend adb，但没有已连接的设备。确认手机开了「USB 调试」并已允许这台电脑。"
}

if ($adb) { $Backend = 'adb' } else { $Backend = 'mtp' }

# ================================================================ MTP 工具
# 全靠 Shell.Application：它能看到的「此电脑」内容和资源管理器里一样。
# 注意两个坑：
#   - 手机上 SIZE 属性恒为 0，真实大小只在 System.Size 里
#   - CopyHere 是异步的，返回时文件可能还没落地，必须轮询
function Get-PhoneItem {
    $sh = New-Object -ComObject Shell.Application
    $dev = $sh.NameSpace(17).Items() | Where-Object { $_.Path -like '*usb#vid_*' } | Select-Object -First 1
    if (-not $dev) { return $null }
    # 设备下通常只有一项：内部存储 / 内部共享存储空间
    return ($dev.GetFolder.Items() | Select-Object -First 1)
}

function Get-ChildFolder($folder, $name) {
    $i = $folder.Items() | Where-Object { $_.Name -eq $name } | Select-Object -First 1
    if ($i -and $i.IsFolder) { return $i.GetFolder }
    return $null
}

function Get-OrCreateFolder($folder, $name) {
    $c = Get-ChildFolder $folder $name
    if ($c) { return $c }
    $folder.NewFolder($name) | Out-Null
    # MTP 建目录也是异步的
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        $c = Get-ChildFolder $folder $name
        if ($c) { return $c }
    }
    throw "建不出目录 $name"
}

function Get-PhoneSize($item) {
    if (-not $item) { return -1 }
    $v = $item.ExtendedProperty('System.Size')
    if ($null -eq $v) { return -1 }
    return [long]$v
}

function Resolve-MtpFolder {
    $dev = Get-PhoneItem
    if (-not $dev) { throw "没找到手机。用 USB 连上，并在手机上选「文件传输 / MTP」模式（不是「仅充电」）。" }

    $f = $dev.GetFolder
    $segments = if ($Target -eq 'download') {
        @('Download', 'elon-on-repeat')
    } else {
        @('Android', 'data', 'com.eonrepeat.app', 'files', 'www')
    }
    $path = @($dev.Name)
    foreach ($s in $segments) {
        $f = Get-OrCreateFolder $f $s
        $path += $s
    }
    return [pscustomobject]@{ Folder = $f; Display = ($path -join '\') }
}

# ================================================================ adb 实现
function Invoke-Adb($desc, $a) {
    Write-Host "==> $desc" -ForegroundColor Cyan
    & $adb @devArgs @a
    if ($LASTEXITCODE -ne 0) { throw "$desc 失败 (exit $LASTEXITCODE)" }
}

$devArgs = @()
if ($Serial) { $devArgs = @('-s', $Serial) }

# ================================================================ 主流程
$files = @()
if ($Id) {
    $json = Join-Path $dataDir "$Id.json"
    $opus = Join-Path $dataDir "$Id.opus"
    if (-not (Test-Path $json)) { throw "找不到 $json" }
    $files += Get-Item $json
    if (Test-Path $opus) { $files += Get-Item $opus }
    # 新场次必须同步 index.json 才会出现在列表里
    $files += Get-Item (Join-Path $dataDir 'index.json')
} else {
    $files = @(Get-ChildItem $dataDir -File)
}

$totalBytes = ($files | Measure-Object -Sum Length).Sum
$totalMB = [math]::Round($totalBytes / 1MB, 1)
Write-Host ''
if ($Backend -eq 'adb') {
    Write-Host '通路: adb（可覆盖、可增量）' -ForegroundColor Green
} else {
    Write-Host '通路: MTP（未检测到 adb，只能新建文件，不能覆盖/删除）' -ForegroundColor Yellow
}
Write-Host "待推送: $($files.Count) 个文件，共 $([math]::Round($totalBytes/1GB,2))GB"
Write-Host ''

if ($Backend -eq 'adb') {
    # ---------------------------------------------------------- adb
    $dest = if ($Target -eq 'download') { '/sdcard/Download/elon-on-repeat' } else { '/sdcard/Android/data/com.eonrepeat.app/files/www' }

    Invoke-Adb '创建目标目录' @('shell', 'mkdir', '-p', "$dest/data")

    if ($Id) {
        foreach ($f in $files) {
            $mb = [math]::Round($f.Length / 1MB, 1)
            Invoke-Adb "推送 $($f.Name) (${mb}MB)" @('push', $f.FullName, "$dest/data/$($f.Name)")
        }
    } else {
        Write-Host "（内容没变的文件 adb 会跳过，改一两句字幕再推只要几秒）"
        # 只推 data/：外壳（js/css/html）在 APK 里，服务器只从 APK assets 提供，
        # 推到外部目录不会被读取。改了界面要重新 build + 安装 APK。
        Invoke-Adb "推送 data/ ($([math]::Round($totalBytes/1GB,2))GB)" @('push', $dataDir, "$dest/")
    }

    Write-Host ''
    Write-Host '==> 校验' -ForegroundColor Cyan
    & $adb @devArgs shell "ls -l $dest/data/index.json" 2>&1
    if ($LASTEXITCODE -ne 0) { throw '推送后找不到 data/index.json，应用会回落到 demo' }
    & $adb @devArgs shell "du -sh $dest/data 2>/dev/null"

    Write-Host ''
    Write-Host '重启应用' -ForegroundColor Cyan
    & $adb @devArgs shell am force-stop com.eonrepeat.app 2>&1
    & $adb @devArgs shell am start -n com.eonrepeat.app/.MainActivity 2>&1
} else {
    # ---------------------------------------------------------- MTP
    $t = Resolve-MtpFolder
    Write-Host "目标: 此电脑\$($t.Display)" -ForegroundColor Cyan
    $destData = Get-OrCreateFolder $t.Folder 'data'
    if (-not $destData) { throw '建不出 data 目录' }

    # 先摸底：哪些已经在手机上
    $existing = @{}
    foreach ($i in $destData.Items()) {
        if (-not $i.IsFolder) { $existing[$i.Name] = (Get-PhoneSize $i) }
    }

    $todo = @()
    $skipped = 0
    $conflict = @()
    foreach ($f in $files) {
        if ($existing.ContainsKey($f.Name)) {
            $skipped++
            if ($existing[$f.Name] -ne $f.Length) { $conflict += $f.Name }
        } else {
            $todo += $f
        }
    }

    if ($skipped -gt 0) {
        Write-Host "已存在，跳过 $skipped 个" -ForegroundColor DarkGray
    }
    if ($conflict.Count -gt 0) {
        Write-Host ''
        Write-Host "注意: 有 $($conflict.Count) 个文件在手机上大小不同（本地是新的），MTP 覆盖不了：" -ForegroundColor Yellow
        $conflict | Select-Object -First 10 | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
        if ($conflict.Count -gt 10) { Write-Host "  ...（还有 $($conflict.Count - 10) 个）" -ForegroundColor Yellow }
        Write-Host '请先在手机「文件管理」里删掉这些文件，再重跑本脚本。' -ForegroundColor Yellow
        Write-Host ''
    }

    if ($todo.Count -eq 0) {
        Write-Host '没有需要新建的文件。' -ForegroundColor Green
    } else {
        $todoMB = [math]::Round((($todo | Measure-Object -Sum Length).Sum) / 1MB, 1)
        Write-Host "开始推送 $($todo.Count) 个文件，共 ${todoMB}MB" -ForegroundColor Cyan

        # MTP 的 CopyHere 是排队异步的，一次全提交，然后轮询落地情况
        $want = @{}
        foreach ($f in $todo) {
            $want[$f.Name] = $f.Length
            $destData.CopyHere($f.FullName, (4 -bor 16 -bor 512 -bor 1024))
        }

        $sw = [Diagnostics.Stopwatch]::StartNew()
        $lastReport = 0
        while ($true) {
            Start-Sleep 2
            $fresh = Resolve-MtpFolder
            $d = Get-OrCreateFolder $fresh.Folder 'data'
            $done = 0
            $doneBytes = 0
            foreach ($i in $d.Items()) {
                if ($i.IsFolder) { continue }
                if (-not $want.ContainsKey($i.Name)) { continue }
                if ((Get-PhoneSize $i) -eq $want[$i.Name]) {
                    $done++
                    $doneBytes += $want[$i.Name]
                }
            }
            $pct = if ($todo.Count) { [int]($done * 100 / $todo.Count) } else { 100 }
            $sec = [int]$sw.Elapsed.TotalSeconds
            if ($sec - $lastReport -ge 10 -or $done -eq $todo.Count) {
                $mbps = if ($sec -gt 0) { [math]::Round($doneBytes / 1MB / $sec, 1) } else { 0 }
                Write-Host ("  {0,3}%  {1}/{2} 个  {3}/{4}MB  {5}MB/s" -f $pct, $done, $todo.Count,
                    [math]::Round($doneBytes/1MB,1), $todoMB, $mbps)
                $lastReport = $sec
            }
            if ($done -eq $todo.Count) { break }
            if ($sec -gt 3600) { throw '推送超时（1 小时），检查手机是否掉线或弹出对话框' }
        }
        $sw.Stop()
        Write-Host "推送完成，用时 $([math]::Round($sw.Elapsed.TotalMinutes,1)) 分钟" -ForegroundColor Green
    }

    # 校验
    Write-Host ''
    Write-Host '==> 校验' -ForegroundColor Cyan
    $check = Resolve-MtpFolder
    $d = Get-OrCreateFolder $check.Folder 'data'
    $idx = $d.Items() | Where-Object { $_.Name -eq 'index.json' } | Select-Object -First 1
    if (-not $idx) { throw '手机上找不到 data/index.json，应用会回落到 demo' }
    $localIdx = (Get-Item (Join-Path $dataDir 'index.json')).Length
    $phoneIdx = Get-PhoneSize $idx
    if ($phoneIdx -eq $localIdx) {
        Write-Host "  index.json OK ($localIdx 字节)" -ForegroundColor Green
    } else {
        Write-Host "  index.json 大小不符: 本地 $localIdx / 手机 $phoneIdx" -ForegroundColor Yellow
        Write-Host "  （手机上那份是旧的，MTP 覆盖不了，需要在手机上删掉再推）" -ForegroundColor Yellow
    }

    if ($Verify -and $Id) {
        Write-Host ''
        Write-Host '==> 读回比对' -ForegroundColor Cyan
        $shl = New-Object -ComObject Shell.Application
        foreach ($f in $files) {
            $item = $d.Items() | Where-Object { $_.Name -eq $f.Name } | Select-Object -First 1
            if (-not $item) { Write-Host "  $($f.Name): 手机上不存在" -ForegroundColor Red; continue }
            $tmpDir = Join-Path $env:TEMP ('eon-verify-' + [guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
            $shl.NameSpace($tmpDir).CopyHere($item, 16)
            for ($i = 0; $i -lt 60; $i++) {
                Start-Sleep 1
                if (Test-Path (Join-Path $tmpDir $f.Name)) { break }
            }
            $back = Join-Path $tmpDir $f.Name
            if (Test-Path $back) {
                $ok = (Get-FileHash $back).Hash -eq (Get-FileHash $f.FullName).Hash
                $tag = if ($ok) { '一致' } else { '不一致' }
                $color = if ($ok) { 'Green' } else { 'Red' }
                Write-Host "  $($f.Name): $tag" -ForegroundColor $color
            } else {
                Write-Host "  $($f.Name): 读回失败" -ForegroundColor Red
            }
            Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }

    Write-Host ''
    Write-Host 'MTP 没法远程重启应用，请在手机上把 Elon on Repeat 划掉重开。' -ForegroundColor Yellow
}

Write-Host ''
Write-Host '完成。' -ForegroundColor Green
