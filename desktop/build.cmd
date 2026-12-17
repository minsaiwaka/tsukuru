@echo off
setlocal
pushd "%~dp0" || exit /b 1
python.exe -X utf8 build.py
set "rc=%ERRORLEVEL%"
popd
pause
exit /b %rc%
