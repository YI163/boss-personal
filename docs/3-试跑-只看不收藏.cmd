@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "BOSS_WORK=%USERPROFILE%\boss-work"
if not exist "%BOSS_WORK%" mkdir "%BOSS_WORK%"
set "FAV_DRY_RUN=1"
set "SCAN_PER_JOB=10"
echo 试跑：只看 10 张卡，不点收藏。
echo 产物目录：%BOSS_WORK%
echo.
node scripts\scan-favorite.mjs 1
echo.
echo 退出码 %ERRORLEVEL%  （0=正常，2=报错，44=软审超时）
echo 看到 ROUND_DONE / END fav 0 就说明链路通了。
pause
