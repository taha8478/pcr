@echo off
rem Starts a tiny local web server and opens the app (needs Python installed)
cd /d "%~dp0"
start "" http://localhost:8080/
python -m http.server 8080
