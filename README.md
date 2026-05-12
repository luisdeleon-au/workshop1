# Titanic Workshop — Flask App

Bilingual (EN/ES), self-contained Flask backend for the **Data Storytelling with Excel — Titanic Dashboard** workshop. Serves the entire frontend and provides all five workshop APIs, including the AI Workshop Assistant powered by Claude.

---

## Quick start

```bash
# 1. Copy the env template and add your Anthropic key
cp .env.example .env
nano .env  # paste your ANTHROPIC_API_KEY

# 2. Run
chmod +x run.sh
./run.sh
```

Open <http://localhost:5000>.

If you don't add an API key, everything still works — the AI assistant just displays a setup hint when a student opens it.

### Manual setup (no shell script)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export ANTHROPIC_API_KEY=sk-ant-...
python app.py
```

---

## Project layout

```
titanic_flask/
├── app.py                  # Flask app — all 7 endpoints
├── requirements.txt
├── gunicorn.conf.py        # Production WSGI config
├── run.sh                  # Dev launcher (creates venv, installs deps, runs)
├── .env.example            # Copy to .env
├── README.md
├── BACKEND_ENDPOINTS.md    # API contracts in detail
│
├── static/                 # Served at root (e.g. /titanic.css)
│   ├── titanic.html        # The workshop page
│   ├── titanic.css
│   ├── titanic.js          # Existing workshop logic (progress, certificate)
│   ├── enhancements.css    # NEW — feature styling
│   ├── enhancements.js     # NEW — all 6 new features
│   ├── scrollnav.css
│   ├── scrollnav.js
│   ├── titanic.csv         # 891-row dataset
│   ├── quick_reference.html
│   └── certificates/       # Generated certificates (auto-created)
│
└── instance/
    └── workshop.db         # SQLite (auto-created)
```

---

## Endpoints

| Method | Path                                       | Purpose                                                |
|--------|--------------------------------------------|--------------------------------------------------------|
| GET    | `/`                                        | Workshop page                                          |
| GET    | `/quick-reference`                         | Quick-reference cheat sheet                            |
| GET    | `/api/health`                              | Diagnostics (API key set? SDK installed?)              |
| GET    | `/api/workshop/progress/<workshop_name>`   | List completed module numbers                          |
| POST   | `/api/workshop/progress/complete`          | Mark a module complete                                 |
| POST   | `/api/workshop/progress/reset`             | Clear all progress + revoke certificate                |
| POST   | `/api/workshop/certificate/generate`       | Generate / fetch printable certificate                 |
| POST   | `/api/workshop/ai-chat`                    | Chat with the AI tutor (proxies to Claude)             |

See `BACKEND_ENDPOINTS.md` for request/response schemas.

---

## How the new features work

| Feature                        | Backend needed?           |
|--------------------------------|---------------------------|
| 🔍 Live Data Explorer (Mod 1)  | No — reads `/titanic.csv` |
| 🧪 Excel Formula Sandbox       | No — pure JS evaluator    |
| 📝 Knowledge Check Quizzes     | No — localStorage         |
| 📓 Per-Module Notes            | No — localStorage         |
| 🏆 Achievements + Analytics    | No — localStorage         |
| 💬 AI Workshop Assistant       | **Yes** — `/api/workshop/ai-chat` |

The assistant uses the Anthropic Python SDK. The student's message + the active module + the language + the recent chat history are sent to Claude with a tutor-flavored system prompt. The reply streams back as plain text.

### Cost control

- Default model: `claude-opus-4-7` (override via `ANTHROPIC_MODEL` env var)
- `max_tokens=600` per reply
- History capped at last 6 turns
- Message length capped at 2000 characters

---

## Production deployment

### Gunicorn behind Nginx (your usual setup)

```bash
pip install -r requirements.txt
gunicorn -c gunicorn.conf.py app:app
```

Nginx site config (similar to your other AU deployments):

```nginx
server {
    listen 80;
    server_name titanic.your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # AI replies can take a few seconds
        proxy_read_timeout 90;
    }
}
```

### systemd unit (example)

```ini
# /etc/systemd/system/titanic-workshop.service
[Unit]
Description=Titanic Workshop Flask App
After=network.target

[Service]
User=www-data
WorkingDirectory=/var/www/titanic_flask
EnvironmentFile=/var/www/titanic_flask/.env
ExecStart=/var/www/titanic_flask/.venv/bin/gunicorn -c gunicorn.conf.py app:app
Restart=always

[Install]
WantedBy=multi-user.target
```

### Migrating to PostgreSQL

When you're ready to share progress across multiple users / Atlantis instances, replace the `db()` function and the `init_db()` schema with psycopg2 / SQLAlchemy. The endpoint logic stays identical — only the storage layer changes.

---

## Adminstrative tasks

```bash
# Reset progress for the workshop (and revoke certificate)
curl -X POST http://localhost:5000/api/workshop/progress/reset \
     -H "Content-Type: application/json" \
     -d '{"workshop_name":"titanic"}'

# Inspect the SQLite DB
sqlite3 instance/workshop.db ".dump"

# Health check
curl http://localhost:5000/api/health
```

---

## Known limitations

- **Single-user state**: the original `titanic.js` was built without auth, so progress is per-deployment (everyone hitting this URL shares the same progress row). For per-user, add a users table and key all rows by `user_id`.
- **The `50formulas.html` link in the workshop** — referenced by the original HTML but not included; add it to `static/` if/when you have it.
- **Certificates are HTML** (print-to-PDF via browser) so we avoid the reportlab dependency. If you'd prefer server-side PDF, swap in reportlab or weasyprint.
