@echo off
rem Builds the image from this folder and uploads it to your Docker Hub account. Needs Docker Desktop, running.
setlocal
cd /d "%~dp0"
if not exist Dockerfile cd ..

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker is not running. Install and start Docker Desktop, then try again.
  goto failed
)
set "VERSION="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "(Get-Content package.json -Raw | ConvertFrom-Json).version"`) do set "VERSION=%%v"
if not defined VERSION (
  echo Could not read the version from package.json.
  goto failed
)
set "OWNER=%~1"
if not defined OWNER set /p "OWNER=Docker Hub user name [faasfs]: "
if not defined OWNER set "OWNER=faasfs"
set "IMAGE=%OWNER%/mediahub"

echo.
echo This uploads %IMAGE%:%VERSION% and %IMAGE%:latest.
docker login
if errorlevel 1 goto failed
docker build --platform linux/amd64 -t %IMAGE%:%VERSION% -t %IMAGE%:latest .
if errorlevel 1 goto failed
docker push %IMAGE%:%VERSION%
if errorlevel 1 goto failed
docker push %IMAGE%:latest
if errorlevel 1 goto failed

echo.
echo Done: https://hub.docker.com/r/%IMAGE%
pause
exit /b 0

:failed
echo.
echo Nothing more was uploaded. See the message above.
pause
exit /b 1
