@echo off
rem Starts Paycheck Planner so your phone on the same Wi-Fi can use it too (access code required).
cd /d "%~dp0"
where py >nul 2>nul && (py server.py --lan) || (python server.py --lan)
pause
