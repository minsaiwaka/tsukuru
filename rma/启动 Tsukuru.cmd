@echo off
setlocal
pushd "%~dp0" || exit /b 1
title Tsukuru
if exist "..\.venv\Scripts\python.exe" (
 "..\.venv\Scripts\python.exe" server.py %*
) else (
 python server.py %*
)
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" pause
exit /b %RESULT%
