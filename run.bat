@echo off
chcp 65001 >nul
title StudyReview 本地服务
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 没找到 Node.js，请先安装：https://nodejs.org/
  pause
  exit /b 1
)

node server.js

echo.
echo 服务已停止。如果刚才浏览器没自动打开，把上面打印的地址手动粘到浏览器里。
pause