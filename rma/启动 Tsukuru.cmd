@echo off
setlocal
pushd "%~dp0" || exit /b 1
title Tsukuru
set "NODE_EXE=node.exe"
if exist "%~dp0runtime\node.exe" set "NODE_EXE=%~dp0runtime\node.exe"
"%NODE_EXE%" -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
 echo Tsukuru requires Node.js 24 or later. Install it or put node.exe in the runtime folder.
 popd
 pause
 exit /b 1
)
"%NODE_EXE%" server.mjs %*
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" pause
exit /b %RESULT%
