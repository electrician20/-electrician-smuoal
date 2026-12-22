@echo off
rem Stops the CRM server that runs in the background.
rem To start it again: double-click run-hidden.vbs (or just restart Windows).
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*run-server.cmd*' -or ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*electrician-crm-pro*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo CRM server stopped.
pause
