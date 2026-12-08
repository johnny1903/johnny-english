@echo off
cd /d "%~dp0"
rem Dung Node va Git di kem trong thu muc runtime (neu co) de chay duoc tren may khac.
if exist "runtime\node\node.exe" set "PATH=%~dp0runtime\node;%PATH%"
if exist "runtime\git\cmd\git.exe" set "PATH=%~dp0runtime\git\cmd;%PATH%"
where node >nul 2>nul || (echo Thieu thu muc runtime. Hay chep lai TOAN BO thu muc du an. & pause & exit /b 1)
echo Hay de cua so nay mo trong khi them video. Dong cua so de tat app.
node server.mjs --open
pause
