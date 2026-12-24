@echo off
rem Control the installed duel server:  rubber status | link | update | restart | pause | resume | logs | uninstall
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0rubber.ps1" %*
