# SkillTrack frontend

The React/Vite frontend uses the FastAPI backend. Start both from the repository root with `./start-dev.ps1` in PowerShell, then open <http://127.0.0.1:5173>. Keep the two server windows open while using the app.

The API defaults to `http://127.0.0.1:8000/api`; override it in this directory's `.env` with `VITE_API_URL` if your API runs elsewhere. Vite reads this setting when it starts, so restart the frontend after changing it. If login or saving says the API cannot be reached, check the backend window and <http://127.0.0.1:8000/api/health>.
