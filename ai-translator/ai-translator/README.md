# AI Translator

A full-stack translation app powered by **Google Gemini** and **Flask**.

## Stack

| Layer    | Technology              |
|----------|-------------------------|
| Frontend | HTML · CSS · JavaScript |
| Backend  | Python Flask            |
| AI       | Google Gemini 1.5 Flash |

---

## Quick Start

### 1 — Clone & install

```bash
git clone <your-repo>
cd ai-translator
pip install -r requirements.txt
```

### 2 — Add your Gemini API key

```bash
cp .env.example .env
# Open .env and replace YOUR_GEMINI_API_KEY_HERE with your real key
```

Get a free key at <https://aistudio.google.com/app/apikey>.

### 3 — Run

```bash
python app.py
```

### 4 — Open

```
http://localhost:5000
```

---

## API Reference

### `POST /translate`

**Request body (JSON)**

```json
{
  "text": "Hello, how are you?",
  "target_language": "Spanish"
}
```

**Success response**

```json
{
  "translated_text": "Hola, ¿cómo estás?"
}
```

**Error response**

```json
{
  "error": "Human-readable error message."
}
```

---

## Supported Languages

English · Spanish · French · German · Hindi · Arabic · Japanese · Chinese · Korean

---

## Features

- 🌍 Translate into 9 languages
- 📋 One-click copy of the result
- 🔄 Swap source ↔ target language
- 🌙 Dark / light mode toggle (persisted in `localStorage`)
- 🕑 Translation history — last 5 translations saved in the browser
- 📏 Live character count with 5,000-character limit
- ⏳ Loading spinner while waiting for the API
- ✅ Input validation on both frontend and backend

---

## Project Structure

```
ai-translator/
├── app.py              # Flask app + Gemini integration
├── requirements.txt
├── .env.example
├── README.md
├── .gitignore
├── templates/
│   └── index.html      # Single-page UI
└── static/
    ├── style.css
    └── script.js
```
