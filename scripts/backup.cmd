@echo off
rem BIDMAN weekly backup: copies all Supabase data and files to Documents\BIDMAN-backups, then checks the copy.
rem Run by Windows Task Scheduler ("BIDMAN weekly backup"). Log: Documents\BIDMAN-backups\backup.log
cd /d "%~dp0.."
set NODE="C:\Program Files\nodejs\node.exe"
set LOG="%~dp0..\..\BIDMAN-backups\backup.log"
if not exist "%~dp0..\..\BIDMAN-backups" mkdir "%~dp0..\..\BIDMAN-backups"
echo.>> %LOG%
echo ===== %date% %time% =====>> %LOG%
%NODE% scripts\backup.mjs >> %LOG% 2>&1
%NODE% scripts\backup-check.mjs >> %LOG% 2>&1
