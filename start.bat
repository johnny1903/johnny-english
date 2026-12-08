@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js truoc: https://nodejs.org & pause & exit /b 1)
node server.mjs --open
pause
