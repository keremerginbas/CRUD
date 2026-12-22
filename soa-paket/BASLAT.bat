@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nodeyok
set "SOA_DB=%~dp0yerel-veri\soa.db"
set "BASE_PATH=/soa"
set "HOST=127.0.0.1"
set "PORT=4181"
node --no-warnings yerel/ornek-veri.js
if errorlevel 1 goto hata
start "" http://127.0.0.1:4181/soa/
cd v2
node --no-warnings --watch server.js
pause
exit /b
:nodeyok
echo Node.js kurulu degil. https://nodejs.org adresinden LTS surumunu kurup yeniden deneyin.
pause
exit /b
:hata
echo HATA: CRM acilamadi. Yukaridaki yaziyi Claude'a gonderin.
pause
