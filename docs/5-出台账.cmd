@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "WORK=%USERPROFILE%\boss-work"
if not exist "%WORK%" set "WORK=%TEMP%\boss"
set "PY="
py -c "import sys" >nul 2>&1 && set "PY=py"
if not defined PY (python -c "import sys" >nul 2>&1 && set "PY=python")
if not defined PY (python3 -c "import sys" >nul 2>&1 && set "PY=python3")
if not defined PY (
  echo [X] 没找到可用的 Python
  pause
  exit /b 1
)
echo 从 %WORK% 出台账（xlsx 需要 pip install openpyxl）
echo.
%PY% scripts\make_ledger.py --work "%WORK%" --title 候选人台账
echo.
pause
