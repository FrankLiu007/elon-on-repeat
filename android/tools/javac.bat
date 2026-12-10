@echo off
REM javac 的包装脚本。
REM
REM 为什么不直接在 PowerShell 里调：& $javac ... @fileArray 时，PowerShell 5.1
REM 会把数组元素按自己的规则重新拼参数串，路径里的空格和反斜杠会被破坏，
REM javac 报「无效的标记: :」。bat 里用 %* 原样透传，不会出这个问题。
REM
REM 参数：%1 = JDK 目录, %2 = android.jar, %3 = 输出目录, 其余 = 源文件

setlocal
set JAVA_DIR=%~1
set ANDROID_JAR=%~2
set OUT_DIR=%~3
shift
shift
shift

"%JAVA_DIR%\bin\javac.exe" -source 8 -target 8 -encoding UTF-8 ^
  -bootclasspath "%ANDROID_JAR%" ^
  -d "%OUT_DIR%" ^
  %1 %2 %3 %4 %5 %6 %7 %8 %9

exit /b %ERRORLEVEL%
