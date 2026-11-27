@echo off
cd /d "%~dp0"
echo Starting GPU Value Ranker server on http://localhost:8787 ...
start "" "http://localhost:8787"
node server.mjs
if errorlevel 1 pause
