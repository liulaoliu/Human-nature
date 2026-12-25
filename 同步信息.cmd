@echo off
chcp 65001 >nul
title Phone Sync Info
cd /d "%~dp0"
node server/lanInfo.ts
echo.
pause
