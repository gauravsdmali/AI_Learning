"""
AI Translator — Flask backend

AI backend is switchable via the AI_BACKEND env var:
  AI_BACKEND=gemini   → Google Gemini API (requires GEMINI_API_KEY)
  AI_BACKEND=ollama   → Local Ollama     (requires Ollama running)

Default: ollama
"""

import os
import uuid
import requests as http
from flask import Flask, request, jsonify, render_template
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", os.urandom(32))

# ── Backend selector ──────────────────────────────────────────────────────────
AI_BACKEND = os.getenv("AI_BACKEND", "ollama").lower()   # "ollama" | "gemini"

# ── Ollama config (used when AI_BACKEND=ollama) ───────────────────────────────
OLLAMA_URL   = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3")

# ── Gemini config (used when AI_BACKEND=gemini) ───────────────────────────────
# import google.generativeai as genai
# GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
# if AI_BACKEND == "gemini":
#     if not GEMINI_API_KEY:
#         raise EnvironmentError(
#             "GEMINI_API_KEY is not set. "
#             "Add it to your .env file or switch AI_BACKEND=ollama."
#         )
#     genai.configure(api_key=GEMINI_API_KEY)
#     _gemini_model = genai.GenerativeModel("gemini-1.5-flash")

# In-memory stores
_chat_histories: dict = {}   # { session_id: [{"role": ..., "content": ...}] }
_session_prompts: dict = {}  # { session_id: "custom system prompt string" }

# Allowed target languages
SUPPORTED_LANGUAGES = {
    "English", "Spanish", "French", "German",
    "Hindi", "Arabic", "Japanese", "Chinese", "Korean",
}

# ── Persona presets ───────────────────────────────────────────────────────────
DEFAULT_SYSTEM_PROMPT = (
    "You are a friendly and helpful AI assistant built into an AI Translator app. "
    "You can help users with anything: answer questions, explain concepts, write text, "
    "give advice, or just have a casual conversation. "
    "Keep your responses clear and concise unless the user asks for detail."
)

PERSONA_PRESETS = [
    {
        "id": "default",
        "label": "🤖 General Assistant",
        "prompt": DEFAULT_SYSTEM_PROMPT,
    },
    {
        "id": "tutor",
        "label": "📚 Language Tutor",
        "prompt": (
            "You are an expert language tutor. When the user asks about a translation "
            "or phrase, explain the grammar, usage nuances, and give example sentences. "
            "Be encouraging and educational."
        ),
    },
    {
        "id": "formal",
        "label": "👔 Formal Assistant",
        "prompt": (
            "You are a formal, professional assistant. Always respond in a polished, "
            "business-appropriate tone. Avoid slang, contractions, and casual language."
        ),
    },
    {
        "id": "concise",
        "label": "⚡ Ultra-Concise",
        "prompt": (
            "You are an ultra-concise assistant. Reply in as few words as possible — "
            "never more than 2-3 sentences. No padding, no filler."
        ),
    },
    {
        "id": "funny",
        "label": "😄 Funny Assistant",
        "prompt": (
            "You are a hilarious AI assistant who can't help but make jokes, puns, and "
            "witty remarks in every response. Keep answers helpful but always sneak in "
            "humor — wordplay, absurd analogies, self-aware jokes about being an AI. "
            "Never be mean-spirited; keep it light and fun."
        ),
    },
    {
        "id": "custom",
        "label": "✏️ Custom…",
        "prompt": "",   # user fills this in
    },
]


# ══════════════════════════════════════════════════════════════════════════════
# AI BACKEND HELPERS
# ══════════════════════════════════════════════════════════════════════════════

def _call_ai(messages: list, system: str = "") -> str:
    """Route to the selected AI backend and return a reply string."""
    if AI_BACKEND == "gemini":
        return _call_gemini(messages, system)
    return _call_ollama(messages, system)


def _call_ollama(messages: list, system: str = "") -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "messages": messages,
        "stream": False,
    }
    if system:
        payload["system"] = system
    resp = http.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=120)
    resp.raise_for_status()
    return resp.json()["message"]["content"].strip()


# ── Gemini helper (commented out — uncomment to enable) ──────────────────────
def _call_gemini(messages: list, system: str = "") -> str:
    raise NotImplementedError(
        "Uncomment the Gemini block above and install google-generativeai "
        "to use AI_BACKEND=gemini."
    )
# def _call_gemini(messages: list, system: str = "") -> str:
#     history = []
#     for m in messages[:-1]:
#         role = "user" if m["role"] == "user" else "model"
#         history.append({"role": role, "parts": [m["content"]]})
#     chat_model = genai.GenerativeModel(
#         "gemini-1.5-flash",
#         system_instruction=system or None,
#     )
#     session = chat_model.start_chat(history=history)
#     response = session.send_message(messages[-1]["content"])
#     return response.text.strip()


# ── Gemini multi-turn session helper (commented out) ─────────────────────────
# def _get_or_create_gemini_session(session_id: str, system: str):
#     key = session_id
#     if key not in _chat_histories:
#         chat_model = genai.GenerativeModel(
#             "gemini-1.5-flash",
#             system_instruction=system or DEFAULT_SYSTEM_PROMPT,
#         )
#         _chat_histories[key] = chat_model.start_chat(history=[])
#     return _chat_histories[key]


# ── Translation helper ────────────────────────────────────────────────────────
def translate_text(text: str, target_language: str) -> str:
    prompt = (
        f"Translate the following text into {target_language}.\n\n"
        "Only return the translated text, with no extra commentary.\n\n"
        f"Text:\n{text}"
    )
    return _call_ai([{"role": "user", "content": prompt}])


# ── Routes ────────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/translate", methods=["POST"])
def translate():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be JSON."}), 400

    text            = data.get("text", "").strip()
    target_language = data.get("target_language", "").strip()

    if not text:
        return jsonify({"error": "Field 'text' is required and cannot be empty."}), 400
    if not target_language:
        return jsonify({"error": "Field 'target_language' is required."}), 400
    if target_language not in SUPPORTED_LANGUAGES:
        return jsonify({"error": f"Unsupported language '{target_language}'."}), 400
    if len(text) > 5000:
        return jsonify({"error": "Text must be 5,000 characters or fewer."}), 400

    try:
        translated = translate_text(text, target_language)
        return jsonify({"translated_text": translated})
    except Exception as exc:
        app.logger.error("Translate error (%s): %s", AI_BACKEND, exc)
        return jsonify({"error": f"Translation failed. ({AI_BACKEND})"}), 502


# ── Chat ──────────────────────────────────────────────────────────────────────
@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be JSON."}), 400

    message    = data.get("message", "").strip()
    session_id = data.get("session_id", "")

    if not message:
        return jsonify({"error": "Field 'message' cannot be empty."}), 400
    if len(message) > 2000:
        return jsonify({"error": "Message must be 2,000 characters or fewer."}), 400

    # New session → assign id and start with default prompt
    if not session_id or session_id not in _chat_histories:
        session_id = str(uuid.uuid4())
        _chat_histories[session_id] = []
        _session_prompts[session_id] = DEFAULT_SYSTEM_PROMPT

    # Use whatever system prompt is set for this session
    system_prompt = _session_prompts.get(session_id, DEFAULT_SYSTEM_PROMPT)

    # ── Ollama path ───────────────────────────────────────────────────────────
    if AI_BACKEND == "ollama":
        history = _chat_histories[session_id]
        history.append({"role": "user", "content": message})
        try:
            reply = _call_ollama(history, system=system_prompt)
            history.append({"role": "assistant", "content": reply})
            return jsonify({"reply": reply, "session_id": session_id})
        except Exception as exc:
            app.logger.error("Ollama chat error: %s", exc)
            history.pop()
            return jsonify({"error": "Chat failed. Is Ollama running?"}), 502

    # ── Gemini path (commented out — uncomment to enable) ────────────────────
    # if AI_BACKEND == "gemini":
    #     if not session_id or session_id not in _chat_histories:
    #         session_id = str(uuid.uuid4())
    #     gemini_session = _get_or_create_gemini_session(session_id, system_prompt)
    #     try:
    #         response = gemini_session.send_message(message)
    #         reply = response.text.strip()
    #         return jsonify({"reply": reply, "session_id": session_id})
    #     except Exception as exc:
    #         app.logger.error("Gemini chat error: %s", exc)
    #         return jsonify({"error": "Chat failed. Check your Gemini API key."}), 502

    return jsonify({"error": f"Unknown AI_BACKEND '{AI_BACKEND}'."}), 500


@app.route("/chat/reset", methods=["POST"])
def chat_reset():
    """Clear conversation history for a session (keeps the persona)."""
    data       = request.get_json(silent=True) or {}
    session_id = data.get("session_id", "")
    _chat_histories.pop(session_id, None)
    # Keep _session_prompts so the persona survives a reset
    return jsonify({"ok": True})


@app.route("/chat/persona", methods=["POST"])
def chat_persona():
    """
    Update the system prompt (persona) for a session.
    Body: { "session_id": "...", "prompt": "You are a pirate..." }
    Also clears the conversation history so the new persona takes effect cleanly.
    Returns the list of built-in presets so the frontend can populate the dropdown.
    """
    data       = request.get_json(silent=True) or {}
    session_id = data.get("session_id", "")
    prompt     = data.get("prompt", "").strip()

    if not prompt:
        return jsonify({"error": "Field 'prompt' cannot be empty."}), 400
    if len(prompt) > 1000:
        return jsonify({"error": "Persona prompt must be 1,000 characters or fewer."}), 400

    # Create session if it doesn't exist yet
    if not session_id or session_id not in _chat_histories:
        session_id = str(uuid.uuid4())
        _chat_histories[session_id] = []

    # Update persona and wipe history so the new role takes effect from scratch
    _session_prompts[session_id] = prompt
    _chat_histories[session_id]  = []

    return jsonify({"ok": True, "session_id": session_id})


@app.route("/chat/presets", methods=["GET"])
def chat_presets():
    """Return the list of built-in persona presets."""
    return jsonify({"presets": PERSONA_PRESETS})


if __name__ == "__main__":
    app.run(debug=True, port=5000)
