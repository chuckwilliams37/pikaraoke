@echo off
setlocal DisableDelayedExpansion
title Karaoke Club - Setup
echo Chuck ^& Deborah's Karaoke Club - Windows setup
if not exist "%~dp0install\club.py" (
  echo Extract the entire ZIP first, then double-click Install Windows.cmd.
  goto failed
)
set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.local\bin;%PATH%"
set "VIRTUAL_ENV="
set "UV_PROJECT_ENVIRONMENT="
set "PYTHONPATH="
set "PYTHONHOME="
where /q uv.exe
if errorlevel 1 call :gettool astral-sh.uv
if errorlevel 1 goto failed
where /q ffmpeg.exe
if errorlevel 1 call :gettool Gyan.FFmpeg
if errorlevel 1 goto failed
where /q ffprobe.exe
if errorlevel 1 call :gettool Gyan.FFmpeg
if errorlevel 1 goto failed
where /q uv.exe || goto refresh
where /q ffmpeg.exe || goto refresh
where /q ffprobe.exe || goto refresh
uv run --no-project --no-config --python 3.12 -- python -I -X utf8 "%~dp0install\club.py" install
if errorlevel 1 goto failed
if not defined CLUB_NO_PAUSE pause
exit /b 0

:gettool
where /q winget.exe
if errorlevel 1 (
  echo Install Windows App Installer or add uv and FFmpeg to PATH, then retry.
  exit /b 1
)
echo Installing missing tool %1 with Windows Package Manager.
winget install --source winget --id %1 -e --scope user
exit /b %errorlevel%

:refresh
echo Close this window and run setup again to pick up the new PATH.
:failed
echo Setup stopped. Check the message above and retry.
if not defined CLUB_NO_PAUSE pause
exit /b 1
