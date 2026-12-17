@echo off
setlocal
pushd "%~dp0.." || exit /b 1
chcp 65001 >nul
set "NODE_EXE=node.exe"
if exist "runtime\node.exe" set "NODE_EXE=runtime\node.exe"
"%NODE_EXE%" config\reset.mjs
popd
pause
