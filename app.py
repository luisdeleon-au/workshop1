"""
Titanic Workshop — Flask backend
================================
Serves the workshop frontend and provides the API for:

  Existing endpoints (used by titanic.js)
    GET  /api/workshop/progress/<workshop_name>
    POST /api/workshop/progress/complete
    POST /api/workshop/progress/reset
    POST /api/workshop/certificate/generate

  New endpoint (used by enhancements.js)
    POST /api/workshop/ai-chat

Storage
  SQLite at instance/workshop.db (auto-created on first run).
  Certificates are written as printable HTML at static/certificates/.

Single-user app — there is no auth. Progress is shared across all visitors
of this deployment, which matches the original behavior of titanic.js.
If you need per-user progress, add a user table and key all rows by user_id.
"""

import io
import os
import re
import sqlite3
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory, abort
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas

# ---------------------------------------------------------------------------
# Optional dependencies
# ---------------------------------------------------------------------------
try:
    from anthropic import Anthropic
    _ANTHROPIC_AVAILABLE = True
except ImportError:
    _ANTHROPIC_AVAILABLE = False

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

# ---------------------------------------------------------------------------
# App + config
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
INSTANCE_DIR = BASE_DIR / "instance"
CERT_DIR = STATIC_DIR / "certificates"
DB_PATH = INSTANCE_DIR / "workshop.db"

INSTANCE_DIR.mkdir(exist_ok=True)
CERT_DIR.mkdir(exist_ok=True)

# `static_url_path=''` means a request to "/titanic.css" is served from static/titanic.css
# so the existing HTML's relative links work without changes.
app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="")

WORKSHOP_TOTAL_MODULES = {"titanic": 6}
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-opus-4-7")
_anthropic_client = None


def get_anthropic_client():
    """Lazy-initialize the Anthropic client so the app boots even without a key."""
    global _anthropic_client
    if _anthropic_client is None and _ANTHROPIC_AVAILABLE and os.environ.get("ANTHROPIC_API_KEY"):
        _anthropic_client = Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    return _anthropic_client


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
def db():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    """Create the schema if it doesn't exist."""
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS progress (
                workshop_name TEXT NOT NULL,
                module_number INTEGER NOT NULL,
                completed_at  TEXT NOT NULL,
                PRIMARY KEY (workshop_name, module_number)
            );

            CREATE TABLE IF NOT EXISTS certificates (
                workshop_name    TEXT PRIMARY KEY,
                verified_name    TEXT NOT NULL,
                issued_at        TEXT NOT NULL,
                certificate_file TEXT NOT NULL
            );
            """
        )


def get_completed_modules(workshop_name):
    with db() as conn:
        rows = conn.execute(
            "SELECT module_number FROM progress WHERE workshop_name = ? ORDER BY module_number",
            (workshop_name,),
        ).fetchall()
    return [r["module_number"] for r in rows]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def slugify(text):
    text = re.sub(r"[^\w\s-]", "", text or "", flags=re.UNICODE).strip().lower()
    return re.sub(r"[\s_-]+", "-", text) or "student"


def now_iso():
    return datetime.utcnow().isoformat(timespec="seconds") + "Z"


# ---------------------------------------------------------------------------
# Frontend routes
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return send_from_directory(STATIC_DIR, "titanic.html")


@app.route("/quick-reference")
def quick_reference():
    return send_from_directory(STATIC_DIR, "quick_reference.html")


# Flask serves the rest of static/ automatically because static_url_path=""


# ---------------------------------------------------------------------------
# Progress API — matches the contracts used by titanic.js
# ---------------------------------------------------------------------------
@app.route("/api/workshop/progress/<workshop_name>", methods=["GET"])
def get_progress(workshop_name):
    completed = get_completed_modules(workshop_name)
    total = WORKSHOP_TOTAL_MODULES.get(workshop_name, 6)
    return jsonify({
        "workshop_name": workshop_name,
        "completed_modules": completed,
        "total_modules": total,
        "completion_percent": round(len(completed) / total * 100) if total else 0,
        "all_modules_completed": len(completed) >= total,
    })


@app.route("/api/workshop/progress/complete", methods=["POST"])
def complete_module():
    data = request.get_json(silent=True) or {}
    workshop_name = data.get("workshop_name")
    module_number = data.get("module_number")

    if not workshop_name or not isinstance(module_number, int):
        return jsonify({"success": False, "error": "workshop_name and module_number required"}), 400

    total = WORKSHOP_TOTAL_MODULES.get(workshop_name, 6)
    if not (1 <= module_number <= total):
        return jsonify({"success": False, "error": f"module_number must be 1..{total}"}), 400

    with db() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO progress (workshop_name, module_number, completed_at) VALUES (?, ?, ?)",
            (workshop_name, module_number, now_iso()),
        )

    completed = get_completed_modules(workshop_name)
    return jsonify({
        "success": True,
        "workshop_name": workshop_name,
        "module_number": module_number,
        "completed_modules": completed,
        "all_modules_completed": len(completed) >= total,
    })


@app.route("/api/workshop/progress/reset", methods=["POST"])
def reset_progress():
    data = request.get_json(silent=True) or {}
    workshop_name = data.get("workshop_name")
    if not workshop_name:
        return jsonify({"success": False, "error": "workshop_name required"}), 400

    with db() as conn:
        conn.execute("DELETE FROM progress     WHERE workshop_name = ?", (workshop_name,))
        conn.execute("DELETE FROM certificates WHERE workshop_name = ?", (workshop_name,))

    return jsonify({"success": True, "workshop_name": workshop_name})


# ---------------------------------------------------------------------------
# Certificate API
# ---------------------------------------------------------------------------
CERT_PNG = STATIC_DIR / "format" / "cert.png"
FONT_DIR = STATIC_DIR / "font"
FONT_NAME = FONT_DIR / "AmsterdamOne.ttf"
FONT_SUBTITLE = FONT_DIR / "arialbi.ttf"
FONT_DATE = FONT_DIR / "arial.ttf"

WORKSHOP_TITLES = {
    "titanic": "Titanic Dashboard Workshop",
}

# Overlay coordinates are tuned for the 1100x850 cert.png artwork.
# Safe empty zones: name slot ~y=320-490, gap before signature ~y=580-615, gap before bottom banner ~y=695-755.
NAME_Y = 355
SUBTITLE_Y = 580
DATE_Y = 635
NAME_FONT_SIZE = 56
SUBTITLE_FONT_SIZE = 32


def render_certificate_pdf(name, workshop_title, out_path):
    """Overlay name, workshop title, and date onto cert.png; write a same-size PDF."""
    img = Image.open(CERT_PNG).convert("RGB")
    draw = ImageDraw.Draw(img)
    w, h = img.size
    cx = w // 2

    name_font = ImageFont.truetype(str(FONT_NAME), NAME_FONT_SIZE)
    draw.text((cx, NAME_Y), name, fill="#1f2937", font=name_font, anchor="mt")

    sub_font = ImageFont.truetype(str(FONT_SUBTITLE), SUBTITLE_FONT_SIZE)
    draw.text((cx, SUBTITLE_Y), workshop_title, fill="#475569", font=sub_font, anchor="mt")

    date_font = ImageFont.truetype(str(FONT_DATE), 18)
    today = datetime.utcnow().strftime("%B %d, %Y")
    draw.text((cx, DATE_Y), today, fill="#475569", font=date_font, anchor="mt")

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    c = pdf_canvas.Canvas(str(out_path), pagesize=(w, h))
    c.drawImage(ImageReader(buf), 0, 0, w, h)
    c.save()



@app.route("/api/workshop/certificate/generate", methods=["POST"])
def generate_certificate():
    data = request.get_json(silent=True) or {}
    workshop_name = data.get("workshop_name")
    verified_name = (data.get("verified_name") or "").strip()

    if not workshop_name or not verified_name:
        return jsonify({"success": False, "error": "workshop_name and verified_name required"}), 400

    total = WORKSHOP_TOTAL_MODULES.get(workshop_name, 6)
    completed = get_completed_modules(workshop_name)
    if len(completed) < total:
        return jsonify({
            "success": False,
            "error": f"All {total} modules must be completed first ({len(completed)}/{total} done)",
        }), 400

    # If already issued, return the existing certificate
    with db() as conn:
        existing = conn.execute(
            "SELECT * FROM certificates WHERE workshop_name = ?", (workshop_name,)
        ).fetchone()

    if existing:
        return jsonify({
            "success": True,
            "already_issued": True,
            "verified_name": existing["verified_name"],
            "issued_at": existing["issued_at"],
            "certificate_url": f"/certificates/{existing['certificate_file']}",
        })

    # Generate fresh certificate
    issued_at = now_iso()
    cert_id = f"AU-{workshop_name.upper()}-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"
    file_name = f"{slugify(verified_name)}-{cert_id}.pdf"

    workshop_title = WORKSHOP_TITLES.get(workshop_name, workshop_name.title())
    render_certificate_pdf(verified_name, workshop_title, CERT_DIR / file_name)

    with db() as conn:
        conn.execute(
            "INSERT INTO certificates (workshop_name, verified_name, issued_at, certificate_file) VALUES (?, ?, ?, ?)",
            (workshop_name, verified_name, issued_at, file_name),
        )

    return jsonify({
        "success": True,
        "verified_name": verified_name,
        "issued_at": issued_at,
        "certificate_url": f"/certificates/{file_name}",
    })


# ---------------------------------------------------------------------------
# AI Workshop Assistant
# ---------------------------------------------------------------------------
MODULE_TITLES = {
    1: "Welcome & Titanic Story",
    2: "Data Detective (cleaning, ISBLANK, IF, helper columns)",
    3: "Pivot Myth Busters (Sex, Pclass, Age, Embarked vs Survived)",
    4: "Visualization Workshop (chart selection, titles)",
    5: "Dashboard Assembly (KPI tiles, slicers, layout)",
    6: "Data Storytelling (5-stage arc, business mapping)",
}

SYSTEM_EN = (
    "You are a friendly, patient Excel and data-analysis tutor helping a student "
    "work through the Atlantis University Titanic Dashboard Workshop. Be concrete, "
    "short, and pedagogical. When a student asks about a formula, show the exact "
    "Excel formula. When they are stuck on a pivot table step, walk them through "
    "the field placements (Rows / Columns / Values / Filters). Reference the column "
    "names from the cleaned dataset: PassengerId, Survived, Pclass, Sex, Age, SibSp, "
    "Parch, Fare, Embarked, plus the cleaned helper columns Age_Group, "
    "Survival_Status, Port. Keep responses under 150 words unless the student "
    "explicitly asks for more depth."
)

SYSTEM_ES = (
    "Eres un tutor amable y paciente de Excel y análisis de datos que ayuda a un "
    "estudiante con el Taller de Dashboard Titanic de Atlantis University. Sé "
    "concreto, breve y pedagógico. Cuando pregunten por una fórmula, muestra la "
    "fórmula exacta de Excel. Cuando estén atascados en una tabla dinámica, "
    "guíalos por las ubicaciones de campos (Filas / Columnas / Valores / Filtros). "
    "Usa los nombres reales del dataset limpio: PassengerId, Survived, Pclass, Sex, "
    "Age, SibSp, Parch, Fare, Embarked, más las columnas limpias Age_Group, "
    "Survival_Status, Port. Mantén respuestas bajo 150 palabras a menos que pidan "
    "más profundidad."
)


@app.route("/api/workshop/ai-chat", methods=["POST"])
def ai_chat():
    data = request.get_json(silent=True) or {}
    user_msg = (data.get("message") or "").strip()
    if not user_msg:
        return jsonify({"error": "message required"}), 400
    if len(user_msg) > 2000:
        return jsonify({"error": "message too long (max 2000 chars)"}), 400

    language = data.get("language", "en")
    module = data.get("module_context")
    history = data.get("history") or []

    client = get_anthropic_client()
    if client is None:
        if not _ANTHROPIC_AVAILABLE:
            err = ("Anthropic SDK not installed. Run: pip install anthropic"
                   if language == "en"
                   else "SDK de Anthropic no instalado. Ejecuta: pip install anthropic")
        else:
            err = ("ANTHROPIC_API_KEY environment variable is not set."
                   if language == "en"
                   else "La variable ANTHROPIC_API_KEY no está configurada.")
        return jsonify({"reply": "⚠️ " + err}), 200  # 200 so the chat UI shows the message

    # Build messages
    system = SYSTEM_ES if language == "es" else SYSTEM_EN
    if isinstance(module, int) and module in MODULE_TITLES:
        system += f"\n\nThe student is currently on Module {module}: {MODULE_TITLES[module]}."

    messages = []
    for turn in history[-6:]:
        role = turn.get("role")
        content = turn.get("content")
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": str(content)[:1500]})
    messages.append({"role": "user", "content": user_msg})

    try:
        response = client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=600,
            system=system,
            messages=messages,
        )
        # Concatenate any text blocks
        reply = "".join(block.text for block in response.content if hasattr(block, "text")).strip()
        if not reply:
            reply = ("Hmm, I didn't generate a reply. Try rephrasing your question."
                     if language == "en"
                     else "No generé una respuesta. Intenta reformular tu pregunta.")
        return jsonify({"reply": reply, "module_context": module, "language": language})

    except Exception as exc:  # noqa: BLE001
        app.logger.exception("ai-chat failure")
        msg = (f"The assistant service hit an error: {exc.__class__.__name__}"
               if language == "en"
               else f"El servicio del asistente tuvo un error: {exc.__class__.__name__}")
        return jsonify({"reply": "⚠️ " + msg}), 200


# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "anthropic_sdk_installed": _ANTHROPIC_AVAILABLE,
        "anthropic_api_key_set": bool(os.environ.get("ANTHROPIC_API_KEY")),
        "anthropic_model": ANTHROPIC_MODEL,
        "db": str(DB_PATH),
        "version": "1.0.0",
    })


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
init_db()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    print(f"Titanic Workshop running on http://127.0.0.1:{port}")
    app.run(host="0.0.0.0", port=port, debug=debug)
