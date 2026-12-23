@echo off
pushd "%~dp0.."
if exist ".venv\Scripts\python.exe" (
 ".venv\Scripts\python.exe" -X utf8 desktop\build.py
) else (
 python -X utf8 desktop\build.py
)
set "RESULT=%ERRORLEVEL%"
popd
exit /b %RESULT%
