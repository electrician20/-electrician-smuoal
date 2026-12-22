@echo off
rem CRM autostart: migrate DB, run server, restart if it stops. URL: http://localhost:4000
rem Started hidden at Windows logon by run-hidden.vbs
cd /d "%~dp0..\server"
if not exist logs mkdir logs
:loop
echo [%date% %time%] starting>> logs\server.log
call npm run migrate >> logs\server.log 2>&1
if errorlevel 1 goto waitdb
node "%cd%\src\index.js" >> logs\server.log 2>&1
echo [%date% %time%] server stopped, restarting>> logs\server.log
timeout /t 5 /nobreak >nul
goto loop
:waitdb
rem PostgreSQL may still be starting after boot - retry
timeout /t 15 /nobreak >nul
goto loop
