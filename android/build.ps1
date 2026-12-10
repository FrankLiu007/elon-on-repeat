# 手工打包 APK —— 不依赖 Gradle / JDK 17。
#
# 为什么绕开 Gradle：
#   AGP 8.x 硬性要求 JDK 17，这台机器只有 8 和 11。改用 build-tools 自带的
#   aapt2 / d8 / zipalign / apksigner，javac 用 11 就够（源码没用到更高特性），
#   不用额外下载任何东西，也不用等 Gradle 首次同步那几十分钟。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File android\build.ps1
#   powershell -ExecutionPolicy Bypass -File android\build.ps1 -SkipWeb   # 跳过前端构建
#
# 产物：android\build\eon-repeat.apk（约 10MB，不含 2.2GB 素材）

param([switch]$SkipWeb)

# 用 Continue 而不是 Stop：javac / d8 / aapt2 都会往 stderr 写正常提示
# （javac 的 deprecation note 就在 stderr），Stop 会把它当成致命错误直接中断。
# 每一步之后都显式检查 $LASTEXITCODE，真正的失败不会漏掉。
$ErrorActionPreference = 'Continue'
$here = $PSScriptRoot
$root = Split-Path $here -Parent

$sdk    = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$bt     = Join-Path $sdk 'build-tools\33.0.0'
$jar    = Join-Path $sdk 'platforms\android-33\android.jar'
$jdk    = 'C:\Users\liuqimin\.jdks\corretto-11.0.19'
$javac  = Join-Path $jdk 'bin\javac.exe'
$jarExe = Join-Path $jdk 'bin\jar.exe'
$keytool = Join-Path $jdk 'bin\keytool.exe'

$out    = Join-Path $here 'build'
$stage  = Join-Path $out 'stage'
$www    = Join-Path $out 'www'
$assets = Join-Path $stage 'assets'

foreach ($p in @($bt, $jar, $javac)) {
  if (-not (Test-Path $p)) { throw "缺少构建工具: $p" }
}

function Step($msg) { Write-Host ""; Write-Host "==> $msg" -ForegroundColor Cyan }

# ---------------------------------------------------------------- 1. 前端
if (-not $SkipWeb) {
  Step '构建前端 (vite build)'
  Push-Location $root
  try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'vite build 失败' }
  } finally { Pop-Location }
} else {
  Step '跳过前端构建，复用现有 dist/'
}

if (-not (Test-Path (Join-Path $root 'dist\index.html'))) {
  throw 'dist/index.html 不存在，先跑一次 npm run build'
}

# ---------------------------------------------------------------- 2. 准备目录
Step '准备打包目录'
Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $stage, $www, $assets | Out-Null

# 只拷外壳。data/ 有 2.2GB，绝不能进 APK：
#   单条目或整包超过 2GiB 就需要 ZIP64，而 Android 的 libziparchive 不支持，
#   安装器会直接拒绝。素材改用 adb push 放到外部目录（见 push-data.ps1）。
# 注意：拷到 $assets（aapt2 link -A 指向这里，会成为 APK 内的 assets/）。
# $www 只用来统计体积。
$include = @('index.html', 'manifest.webmanifest', 'assets', 'demo', 'icons')
foreach ($item in $include) {
  $src = Join-Path $root "dist\$item"
  if (-not (Test-Path $src)) {
    Write-Warning "dist/$item 不存在，跳过"
    continue
  }
  if ((Get-Item $src).PSIsContainer) {
    # 目录要拷内容而不是拷目录本身：Copy-Item $dir -Destination $existing -Recurse
    # 会生成 assets/assets/...，而且会把 Windows 的反斜杠带进 APK 内的路径，
    # 到 Android 上资源就找不到了。这里手工建目录逐项拷。
    $target = Join-Path $assets $item
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item (Join-Path $src '*') -Destination $target -Recurse -Force
  } else {
    Copy-Item $src -Destination $assets -Force
  }
}
# 故意不拷 sw.js：本地素材已经是 127.0.0.1 直读，Service Worker 再缓存一份
# 只会把 2.2GB 音频复制进 Cache Storage，翻倍占空间且拖慢 seek。

$shellSize = [math]::Round(((Get-ChildItem $assets -Recurse -File | Measure-Object -Sum Length).Sum / 1MB), 2)
Write-Host "    外壳体积: ${shellSize}MB"

# ---------------------------------------------------------------- 3. 图标
Step '生成启动图标'
if (-not (Test-Path (Join-Path $here 'res\mipmap-xxxhdpi\ic_launcher.png'))) {
  Push-Location $root
  try { & node android\tools\make-icons.mjs } finally { Pop-Location }
} else {
  Write-Host '    图标已存在，跳过'
}

# ---------------------------------------------------------------- 4. 资源编译
Step 'aapt2 compile (res)'
$resZip = Join-Path $out 'res.zip'
& (Join-Path $bt 'aapt2.exe') compile --dir (Join-Path $here 'res') -o $resZip
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

Step 'aapt2 link (manifest + res)'
$baseApk = Join-Path $out 'base.apk'
# 不在这里用 -A 带 assets：Windows 上 aapt2 会把目录分隔符写成反斜杠
# （assets/icons\favicon.svg），而 Android 的 AssetManager 按正斜杠查找，
# 运行时全部 404。assets 稍后用 .NET ZipArchive 单独写入（见下一步），
# 条目名由我们自己拼，能保证是正斜杠。
& (Join-Path $bt 'aapt2.exe') link `
  -o $baseApk `
  -I $jar `
  --manifest (Join-Path $here 'AndroidManifest.xml') `
  --auto-add-overlay `
  --min-sdk-version 24 `
  --target-sdk-version 33 `
  $resZip
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

# ---------------------------------------------------------- 4.5 写入 assets
Step '写入 assets（ZipArchive，正斜杠）'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apk = [System.IO.Compression.ZipFile]::Open($baseApk, 'Update')
try {
  foreach ($f in Get-ChildItem $assets -Recurse -File) {
    # 用 / 拼条目名，与 Android 的 AssetManager 查找方式一致
    $rel = $f.FullName.Substring($assets.Length + 1).Replace('\', '/')
    $entryName = "assets/$rel"
    $existing = $apk.GetEntry($entryName)
    if ($existing) { $existing.Delete() }
    $entry = $apk.CreateEntry($entryName, [System.IO.Compression.CompressionLevel]::NoCompression)
    $out2 = $entry.Open()
    try {
      $in2 = [System.IO.File]::OpenRead($f.FullName)
      try { $in2.CopyTo($out2) } finally { $in2.Dispose() }
    } finally { $out2.Dispose() }
    Write-Host "    $entryName"
  }
} finally { $apk.Dispose() }

# ---------------------------------------------------------------- 5. 编译 Java
Step 'javac (JDK 11)'
$classes = Join-Path $out 'classes'
New-Item -ItemType Directory -Force -Path $classes | Out-Null
# PowerShell 5.1 传数组给原生 exe 时会把元素重新拼成参数串，路径里的空格和
# 反斜杠会被破坏，javac 报「无效的标记: :」。改用 @argfile 并把路径统一换成
# 正斜杠（argfile 里反斜杠是转义字符，必须避开）。
# -bootclasspath 只有 -source 8 及以下支持；源码没用到 9+ 语法，用 8 没问题。
$argFile = Join-Path $out 'javac-args.txt'
$jarF = $jar -replace '\\', '/'
$outF = $classes -replace '\\', '/'
$srcs = Get-ChildItem (Join-Path $here 'src') -Recurse -Filter *.java |
  ForEach-Object { '"' + ($_.FullName -replace '\\', '/') + '"' }
$argLines = @('-source', '8', '-target', '8', '-encoding', 'UTF-8',
  '-bootclasspath', "`"$jarF`"", '-d', "`"$outF`"") + $srcs
Set-Content -Path $argFile -Value $argLines -Encoding ASCII
& $javac "@$argFile" 2>&1 | ForEach-Object { Write-Host "    $_" }
if ($LASTEXITCODE -ne 0) { throw 'javac 失败' }

Step 'd8 (classes -> dex)'
$dexOut = Join-Path $out 'dex'
New-Item -ItemType Directory -Force -Path $dexOut | Out-Null
$classFiles = Get-ChildItem $classes -Recurse -Filter *.class | ForEach-Object { $_.FullName }
& (Join-Path $bt 'd8.bat') --min-api 24 --lib $jar --output $dexOut @classFiles 2>&1 | ForEach-Object { Write-Host "    $_" }
if ($LASTEXITCODE -ne 0) { throw 'd8 失败' }

# ---------------------------------------------------------------- 6. 组装
Step '把 classes.dex 放进 APK'
$dex = Join-Path $dexOut 'classes.dex'
if (-not (Test-Path $dex)) { throw "d8 没产出 classes.dex" }
Push-Location $dexOut
try {
  # jar 能直接写 zip（apk 就是 zip），不用额外装 7z
  & $jarExe uf $baseApk classes.dex
  if ($LASTEXITCODE -ne 0) { throw 'jar 写入 classes.dex 失败' }
} finally { Pop-Location }

Step 'zipalign'
$aligned = Join-Path $out 'aligned.apk'
& (Join-Path $bt 'zipalign.exe') -f -p 4 $baseApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign 失败' }

# ---------------------------------------------------------------- 7. 签名
Step '签名（debug keystore，自用足够）'
$ks = Join-Path $env:USERPROFILE '.android\debug.keystore'
if (-not (Test-Path $ks)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $ks) | Out-Null
  & $keytool -genkeypair -v -keystore $ks -storepass android -keypass android `
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 `
    -dname "CN=Android Debug,O=Android,C=US" 2>&1 | Out-Null
  Write-Host "    已创建 $ks"
}

$final = Join-Path $out 'eon-repeat.apk'
& (Join-Path $bt 'apksigner.bat') sign `
  --ks $ks --ks-pass pass:android --key-pass pass:android `
  --ks-key-alias androiddebugkey `
  --out $final $aligned
if ($LASTEXITCODE -ne 0) { throw 'apksigner 失败' }

& (Join-Path $bt 'apksigner.bat') verify $final 2>&1 | ForEach-Object { Write-Host "    $_" }

$size = [math]::Round((Get-Item $final).Length / 1MB, 2)
Write-Host ""
Write-Host "=========================================" -ForegroundColor Green
Write-Host " APK: $final" -ForegroundColor Green
Write-Host " 体积: ${size}MB" -ForegroundColor Green
Write-Host "=========================================" -ForegroundColor Green
Write-Host ""
Write-Host "下一步：" -ForegroundColor Yellow
Write-Host "  1. 连手机（开 USB 调试）"
Write-Host "  2. 安装:  adb install -r android\build\eon-repeat.apk"
Write-Host "  3. 推素材: powershell -File android\push-data.ps1"
