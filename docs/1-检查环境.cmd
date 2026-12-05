@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ================= 环境自检 =================
echo.
echo [1/4] Node.js
where node >nul 2>&1
if errorlevel 1 (
  echo   [X] 没找到 node.exe。请先装 Node.js LTS：https://nodejs.org/zh-cn
  goto :done
)
for /f "delims=" %%v in ('node -v') do echo   [OK] Node %%v
echo.
echo [2/4] Python
set "PY="
py -c "import sys" >nul 2>&1 && set "PY=py"
if not defined PY (python -c "import sys" >nul 2>&1 && set "PY=python")
if not defined PY (python3 -c "import sys" >nul 2>&1 && set "PY=python3")
if not defined PY (
  echo   [X] 没找到可用的 Python。请装 Python 3.10+ 并勾选 Add python.exe to PATH
  goto :done
)
echo   [OK] 解释器：%PY% & %PY% -V
echo.
echo [3/4] 自检脚本（4 项都要看到 OK / passed）
node scripts\core\selftest-flow.mjs
node scripts\scan-favorite.mjs --pacing-selftest
node scripts\scan-favorite.mjs --selfcheck-judge
%PY% scripts\judge.py --selftest
echo.
echo [4/4] Chrome 调试端口 9333
powershell -NoProfile -Command "try { $r = Invoke-RestMethod http://127.0.0.1:9333/json/version -TimeoutSec 3; '   [OK] ' + $r.Browser } catch { '   [ ] 未监听（正常，需要先双击 2-启动Chrome调试实例.cmd）' }"
:done
echo.
pause
