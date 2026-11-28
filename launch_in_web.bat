@echo off
cd /d "%~dp0"
echo Starting PC Components Ranker server on http://localhost:8787 ...
start "" "http://localhost:8787"
node server.mjs
if errorlevel 1 pause
