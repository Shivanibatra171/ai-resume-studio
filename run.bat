@echo off
cd /d "%~dp0"
set PORT=5501

echo ========================================================
echo      AI-Powered Resume Builder ^& Job Matcher v2.0
echo ========================================================
echo.

where python >nul 2>nul
if %errorlevel%==0 (
    set PY_CMD=python
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        set PY_CMD=py
    ) else (
        echo Python nahi mila. Directly browser mein index.html khola ja raha hai...
        echo (Full backend, SQLite database aur AI support ke liye Python install karein.)
        start "" "index.html"
        pause
        exit /b
    )
)

%PY_CMD% -c "import fastapi, uvicorn, requests, pydantic" >nul 2>nul
if %errorlevel%==0 (
    echo [Mode] FastAPI Backend + SQLite Database
    echo Server start ho raha hai: http://127.0.0.1:%PORT%
    echo API Docs available at:    http://127.0.0.1:%PORT%/docs
    echo Band karne ke liye Ctrl+C dabayein ya is window ko close karein.
    echo.
    start /b "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:%PORT%"
    %PY_CMD% -m uvicorn server:app --host 127.0.0.1 --port %PORT%
) else (
    echo [Mode] Static HTTP Fallback ^(FastAPI/Uvicorn install nahi mila^)
    echo Backend install karne ke liye: pip install -r requirements.txt
    echo Server start ho raha hai: http://127.0.0.1:%PORT%
    echo Band karne ke liye Ctrl+C dabayein ya is window ko close karein.
    echo.
    start /b "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:%PORT%"
    %PY_CMD% -m http.server %PORT% --bind 127.0.0.1
)

echo.
echo Server band ho gaya hai.
pause
