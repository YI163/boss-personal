@echo off
chcp 65001 >nul
setlocal
set "PROF=%USERPROFILE%\.boss-prof"
set "PORT=9333"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
  echo [X] 没找到 Google Chrome，请先安装。
  pause
  exit /b 1
)
echo 配置目录：%PROF%
echo 调试端口：127.0.0.1:%PORT%
echo.
start "" "%CHROME%" --user-data-dir="%PROF%" --remote-debugging-port=%PORT% --no-first-run --no-default-browser-check --new-window "https://www.zhipin.com/web/chat/recommend"
timeout /t 6 >nul
powershell -NoProfile -Command "try { $r = Invoke-RestMethod http://127.0.0.1:9333/json/version -TimeoutSec 4; '调试端口已就绪：' + $r.Browser } catch { '调试端口没起来：可能被别的程序占用，或 Chrome 已在运行（先完全退出 Chrome 再试）' }"
echo.
echo 下一步：在打开的窗口里点【我要招聘】登录，登录成功后再双击 3-试跑-只看不收藏.cmd
pause
