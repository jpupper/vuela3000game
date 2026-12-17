@echo off
setlocal
cd /d "%~dp0"
set PORT=8000

echo Iniciando VuelaGame (servidor Node) en http://localhost:%PORT% ...
echo Guarda configuracion en config.json (tecla S) y rankings en rankings.json
echo Presiona Ctrl+C o cierra esta ventana para detener el servidor.

where node >nul 2>&1
if %errorlevel%==0 (
    start /b "" cmd /c "ping -n 2 127.0.0.1 >nul & start http://localhost:%PORT%"
    node server.js
    goto :eof
)

echo Error: No se encontro Node.js instalado para iniciar server.js.
pause
