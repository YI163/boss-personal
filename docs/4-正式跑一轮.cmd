@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "BOSS_WORK=%USERPROFILE%\boss-work"
if not exist "%BOSS_WORK%" mkdir "%BOSS_WORK%"
echo ⚠ 这一步会真的点「收藏」。建议先用 3-试跑 确认登录和页面都正常。
echo.
set /p N=这一轮最多收藏几个人（直接回车=5）：
if "%N%"=="" set "N=5"
set "SCAN_PER_JOB=100"
echo.
echo 收藏目标 %N% 人，每个岗位看 %SCAN_PER_JOB% 张，产物在 %BOSS_WORK%
echo 想中途停就按 Ctrl+C。
pause
node scripts\scan-favorite.mjs %N%
echo.
echo 退出码 %ERRORLEVEL%
echo 出了台账：双击 5-出台账.cmd
pause
