# Backend Endpoints — New Features

This revision of the Titanic Workshop adds **one new Flask endpoint** required by the AI Workshop Assistant feature. All other features (Data Explorer, Formula Sandbox, Quizzes, Notes, Achievements) run 100% client-side and need no backend changes.

---

## 1. AI Workshop Assistant

### `POST /api/workshop/ai-chat`

Proxies a student's chat message to Claude and returns the assistant's reply. Keeping this on the backend (rather than calling the Anthropic API from the browser) avoids exposing your API key.

**Request body**

```json
{
  "workshop_name": "titanic",
  "message": "Why does ISBLANK return TRUE for cells I see as empty?",
  "module_context": 2,
  "language": "en",
  "history": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ]
}
```

| Field            | Type         | Notes                                                         |
|------------------|--------------|---------------------------------------------------------------|
| `workshop_name`  | string       | Always `"titanic"` for this workshop                          |
| `message`        | string       | The student's current question                                |
| `module_context` | int \| null  | Active module (1–6) based on scroll position, or null         |
| `language`       | `"en"`/`"es"`| Active UI language                                            |
| `history`        | array        | Last ~6 turns of the conversation, oldest-first               |

**Response body**

```json
{ "reply": "Excel sees a cell as blank when ..." }
```

The frontend also accepts `{ "message": "..." }` as a fallback key.

**Error handling**

Any non-2xx response triggers a friendly fallback message in the chat panel pointing users to this file, so partial deployments degrade gracefully.

---

### Example Flask handler (Anthropic Python SDK)

```python
import os
from flask import request, jsonify
from anthropic import Anthropic

client = Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

MODULE_TITLES = {
    1: "Welcome & Titanic Story",
    2: "Data Detective (cleaning)",
    3: "Pivot Myth Busters",
    4: "Visualization Workshop",
    5: "Dashboard Assembly",
    6: "Data Storytelling",
}

SYSTEM_EN = """You are a friendly, patient Excel and data-analysis tutor helping a student work through the Atlantis University Titanic Dashboard Workshop. Be concrete, short, and pedagogical. When a student asks about a formula, show the exact Excel formula. When they're stuck on a pivot table step, walk them through the field placements. Reference the column names from the cleaned dataset (PassengerId, Survived, Pclass, Sex, Age, SibSp, Parch, Fare, Embarked, plus the cleaned columns Age_Group, Survival_Status, Port). Keep responses under 150 words unless they ask for more."""

SYSTEM_ES = """Eres un tutor amable y paciente de Excel y análisis de datos que ayuda a un estudiante con el Taller de Dashboard Titanic de Atlantis University. Sé concreto, breve y pedagógico. Cuando pregunten sobre una fórmula, muestra la fórmula exacta de Excel. Cuando estén atascados en un paso de tabla dinámica, guíalos por las ubicaciones de campos. Referencia las columnas del dataset limpio (PassengerId, Survived, Pclass, Sex, Age, SibSp, Parch, Fare, Embarked, más las limpias Age_Group, Survival_Status, Port). Mantén respuestas bajo 150 palabras a menos que pidan más."""


@app.route("/api/workshop/ai-chat", methods=["POST"])
def ai_chat():
    data = request.get_json() or {}
    user_msg = (data.get("message") or "").strip()
    if not user_msg:
        return jsonify({"reply": "Empty message."}), 400

    lang = data.get("language", "en")
    module = data.get("module_context")
    history = data.get("history", [])[-6:]   # cap history

    system = SYSTEM_ES if lang == "es" else SYSTEM_EN
    if module and module in MODULE_TITLES:
        system += f"\n\nStudent is currently on Module {module}: {MODULE_TITLES[module]}."

    # Build messages — filter to just role + content
    messages = [
        {"role": m["role"], "content": m["content"]}
        for m in history
        if m.get("role") in ("user", "assistant") and m.get("content")
    ]
    messages.append({"role": "user", "content": user_msg})

    response = client.messages.create(
        model="claude-opus-4-7",
        max_tokens=600,
        system=system,
        messages=messages,
    )
    reply = response.content[0].text if response.content else ""
    return jsonify({"reply": reply})
```

### Required environment variable

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

### Required pip package

```bash
pip install anthropic
```

### Optional hardening

- **Rate limit per IP** — add Flask-Limiter, e.g. 30 requests/hour.
- **Token caps** — `max_tokens=600` is already conservative; reduce further if cost-sensitive.
- **Logging** — log `workshop_name`, `module_context`, and reply length (not message content) to track usage by module.
- **Profanity / off-topic filtering** — the system prompt already steers responses; you can add a pre-filter on `user_msg` if needed.

---

## Existing endpoints (unchanged)

The revision **does not touch** any of these:

- `POST /api/workshop/progress/{workshop_name}`
- `POST /api/workshop/progress/complete`
- `POST /api/workshop/progress/reset`
- `POST /api/workshop/certificate/generate`

Everything they already do continues to work.

---

## Client-side data (no backend involved)

These features store data only in the browser's `localStorage` under the key `titanic_workshop_state_v2`:

- Quiz scores per module
- Per-module notes
- Earned achievement badges
- Time-on-module measurements
- Recent chat history (last 6 turns)

If you ever want these on the server (e.g. for analytics across students), you can add a single batch-save endpoint and call it from `enhancements.js` in the `saveState()` function — but the workshop is fully functional without it.
