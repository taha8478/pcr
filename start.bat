@echo off
rem Windows shortcut: starts the dev server (needs Node.js) and opens the app
cd /d "%~dp0"
start "" http://localhost:8080/
node scripts\serve.mjs
