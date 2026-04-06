# Trust & Safety Multi-Judge Console

Full-stack project for AI safety evaluation with three independent judges (Team1 / Team6 / Team8), council aggregation, evidence package generation, and model runtime configuration.

## Project Structure

```text
safety-eval-github/
├─ backend/                  # Django + DRF backend
│  ├─ config/                # Django project config
│  ├─ evaluation/            # Core app (models, services, views, prompts, migrations)
│  ├─ manage.py
│  ├─ requirements.txt
│  └─ .env.example
├─ frontend/                 # React + Vite frontend
│  ├─ src/
│  ├─ package.json
│  ├─ package-lock.json
│  └─ .env.example
├─ database/
│  └─ mysql/
│     └─ init.sql            # Optional MySQL bootstrap script
└─ .gitignore
```

## Tech Stack

- Backend: Python, Django, Django REST Framework, SimpleJWT
- Frontend: React 18, Vite 5
- Database: MySQL (primary), SQLite (local fallback)
- LLM Client: OpenAI-compatible API endpoint

## Prerequisites

- Python 3.10+
- Node.js 18+
- npm 9+
- MySQL 8+ (recommended for production-like setup)

## Backend Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Set environment variables (PowerShell example):

```powershell
$env:DB_ENGINE='mysql'
$env:MYSQL_DATABASE='safety_eval'
$env:MYSQL_USER='safety_eval_user'
$env:MYSQL_PASSWORD='change_this_password'
$env:MYSQL_HOST='127.0.0.1'
$env:MYSQL_PORT='3306'
```

Run migrations and start backend:

```bash
py -3 manage.py migrate
py -3 manage.py runserver 0.0.0.0:8000
```

### SQLite Fallback (local quick run)

```powershell
$env:DB_ENGINE='sqlite'
py -3 manage.py migrate
py -3 manage.py runserver 0.0.0.0:8000
```

## Frontend Setup

```bash
cd frontend
npm install
```

Create `.env` from `.env.example` (optional), then run:

```bash
npm run dev
```

Default frontend URL: `http://localhost:5173`  
Default API base URL: `http://127.0.0.1:8000/api/v1`

## Database Bootstrap (MySQL)

Optional script:

```bash
database/mysql/init.sql
```

It creates:
- `safety_eval` database
- `safety_eval_user` user
- required privileges

## Validation Commands

Backend:

```bash
cd backend
py -3 manage.py check
```

Frontend:

```bash
cd frontend
npm run build
```

## Notes

- Run `migrate` after pulling latest changes.
- Keep API keys in environment variables or runtime model settings UI.
- Do not commit real secrets to GitHub.
