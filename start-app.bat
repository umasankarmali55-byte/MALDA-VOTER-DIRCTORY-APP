@echo off
title MALDA VOTER DIRECTORY - Local Offline Server
cd /d "%~dp0"
echo Starting MALDA VOTER DIRECTORY on http://127.0.0.1:8080 ...
node start-server.js
pause
