#!/usr/bin/env bash
# Convenience launcher for the Titanic Workshop Flask app.
set -e

cd "$(dirname "$0")"

# Create virtualenv if it doesn't exist
if [ ! -d ".venv" ]; then
    echo "Creating virtualenv at .venv …"
    python3 -m venv .venv
fi

source .venv/bin/activate

# Install/refresh deps
pip install --quiet --upgrade pip
pip install --quiet -r requirements.txt

# Helpful warning if API key is missing
if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ ! -f .env ]; then
    echo
    echo "⚠️  No ANTHROPIC_API_KEY found. The AI Assistant chat panel will work,"
    echo "    but it will show a setup hint instead of real replies."
    echo "    Copy .env.example to .env and add your key to enable it."
    echo
fi

exec python app.py
