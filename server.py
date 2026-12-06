
from google.genai import types
import os
import time
import base64
import sqlite3
import hashlib
from collections import defaultdict

from flask import Flask, render_template, request, jsonify, Response
from flask_cors import CORS
from google import genai
from google.genai import types
from dotenv import load_dotenv, dotenv_values
from werkzeug.utils import secure_filename


# =========================================================
# LOAD ENVIRONMENT VARIABLES
# =========================================================

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(dotenv_path=os.path.join(PROJECT_ROOT, '.env'))
load_dotenv(dotenv_path=os.path.join(APP_DIR, '.env'))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
if not GEMINI_API_KEY:
    # Also accept differently-cased key names in .env files.
    for env_path in (os.path.join(PROJECT_ROOT, ".env"), os.path.join(APP_DIR, ".env")):
        for key, value in dotenv_values(env_path).items():
            if key and key.casefold() == "gemini_api_key" and value and value.strip():
                GEMINI_API_KEY = value.strip()
                break
        if GEMINI_API_KEY:
            break

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()

if not GEMINI_API_KEY:
    print("WARNING: GEMINI_API_KEY was not found in .env")


# =========================================================
# FLASK SETUP
# =========================================================

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = os.path.join(
    os.path.dirname(__file__),
    "static",
    "uploads"
)

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER


# =========================================================
# GEMINI SETUP
# =========================================================

gemini_client = genai.Client(
    api_key=GEMINI_API_KEY,
    http_options={"api_version": "v1beta"}
) if GEMINI_API_KEY else None


# =========================================================
# RATE LIMITING
# =========================================================

request_tracker = defaultdict(list)

RATE_LIMIT_WINDOW = 50
MAX_REQUESTS_PER_WINDOW = 15


# =========================================================
# DATABASE
# =========================================================

DB_FILE = "users.db"


def get_db_connection():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():

    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            username TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            email TEXT
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            role TEXT,
            text TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()


init_db()


# =========================================================
# PASSWORD HASH
# =========================================================

def hash_password(password):
    return hashlib.sha256(
        password.encode("utf-8")
    ).hexdigest()


# =========================================================
# HOME
# =========================================================

@app.route("/")
def index():
    return render_template("index.html")


# =========================================================
# FILE UPLOAD
# =========================================================

@app.route("/upload", methods=["POST"])
def upload_file():

    if "file" not in request.files:
        return jsonify({
            "success": False,
            "message": "No file part"
        })

    file = request.files["file"]

    if file.filename == "":
        return jsonify({
            "success": False,
            "message": "No selected file"
        })

    filename = secure_filename(file.filename)

    filepath = os.path.join(
        app.config["UPLOAD_FOLDER"],
        filename
    )

    file.save(filepath)

    return jsonify({
        "success": True,
        "filename": filename,
        "url": f"/static/uploads/{filename}"
    })


# =========================================================
# REGISTER
# =========================================================

@app.route("/register", methods=["POST"])
def register():

    data = request.get_json(silent=True) or {}

    username = data.get("username")
    password = data.get("password")
    email = data.get("email")

    if not username or not password:
        return jsonify({
            "success": False,
            "message": "Username and password are required"
        })

    conn = get_db_connection()
    cursor = conn.cursor()

    try:

        cursor.execute("""
            INSERT INTO users
            (username, password_hash, email)
            VALUES (?, ?, ?)
        """, (
            username,
            hash_password(password),
            email
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Registered successfully"
        })

    except sqlite3.IntegrityError:

        return jsonify({
            "success": False,
            "message": "Username already exists"
        })

    finally:

        conn.close()


# =========================================================
# LOGIN
# =========================================================

@app.route("/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    username = data.get("username")
    password = data.get("password")

    if not username or not password:
        return jsonify({
            "success": False,
            "message": "Username and password are required"
        })

    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT password_hash
        FROM users
        WHERE username = ?
    """, (username,))

    row = cursor.fetchone()

    conn.close()

    if not row:
        return jsonify({
            "success": False,
            "message": "User not found. Please sign up first."
        })

    if row["password_hash"] == hash_password(password):

        return jsonify({
            "success": True,
            "username": username
        })

    return jsonify({
        "success": False,
        "message": "Incorrect password. Please try again."
    })


# =========================================================
# CHAT HISTORY
# =========================================================

@app.route("/history/<username>")
def get_history(username):

    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT id, role, text
        FROM chat_history
        WHERE username = ?
        ORDER BY timestamp ASC, id ASC
    """, (username,))

    rows = cursor.fetchall()

    conn.close()

    return jsonify({
        "success": True,
        "history": [
            {
                "id": row["id"],
                "role": row["role"],
                "text": row["text"]
            }
            for row in rows
        ]
    })


# =========================================================
# DELETE CHAT HISTORY ITEM
# =========================================================

@app.route("/history/<int:msg_id>", methods=["DELETE"])
def delete_history_item(msg_id):

    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT username, timestamp
        FROM chat_history
        WHERE id = ?
    """, (msg_id,))

    row = cursor.fetchone()

    if not row:
        conn.close()

        return jsonify({
            "success": False,
            "message": "Message not found"
        })

    username = row["username"]
    timestamp = row["timestamp"]

    cursor.execute("""
        DELETE FROM chat_history
        WHERE id = ?
    """, (msg_id,))

    # Delete the next AI response
    cursor.execute("""
        SELECT id, role
        FROM chat_history
        WHERE username = ?
        AND timestamp >= ?
        AND id > ?
        ORDER BY id ASC
        LIMIT 1
    """, (
        username,
        timestamp,
        msg_id
    ))

    next_row = cursor.fetchone()

    if next_row and next_row["role"] == "ai":

        cursor.execute("""
            DELETE FROM chat_history
            WHERE id = ?
        """, (next_row["id"],))

    conn.commit()
    conn.close()

    return jsonify({
        "success": True
    })


# =========================================================
# RATE LIMIT CHECK
# =========================================================

def check_rate_limit(username):

    if not username:
        return True

    current_time = time.time()

    request_tracker[username] = [
        request_time
        for request_time in request_tracker[username]
        if current_time - request_time < RATE_LIMIT_WINDOW
    ]

    if len(request_tracker[username]) >= MAX_REQUESTS_PER_WINDOW:
        return False

    request_tracker[username].append(current_time)

    return True


# =========================================================
# CHAT
# =========================================================

@app.route("/chat", methods=["POST"])
def chat():

    data = request.get_json(silent=True) or {}

    user_text = data.get("text", "").strip()
    history = data.get("history", [])
    file_url = data.get("file_url")
    tone = data.get("tone", "Professional")
    username = data.get("username")

    if not user_text and not file_url:

        return jsonify({
            "success": False,
            "error": "Please enter a message or upload a file."
        })


    # -----------------------------------------------------
    # RATE LIMIT
    # -----------------------------------------------------

    if username:

        if not check_rate_limit(username):

            return jsonify({
                "success": False,
                "error": "Too many requests. Please wait a moment."
            })


    # -----------------------------------------------------
    # CHECK GEMINI
    # -----------------------------------------------------

    if not gemini_client:
        return jsonify({
            "success": False,
            "error": "Gemini API key is missing. Add GEMINI_API_KEY to your .env file."
        })


    # -----------------------------------------------------
    # TONE
    # -----------------------------------------------------

    instructions = {

        "Professional":
            "Be professional, formal, clear and efficient.",

        "Friendly":
            "Be warm, friendly, welcoming and helpful. You may use emojis.",

        "Humorous":
            "Be witty and friendly. Use light humor when appropriate.",

        "Brief":
            "Be extremely concise. Answer in one or two short sentences."
    }


    current_instruction = f"""
You are ClaudeX Assistant.

Your name is ClaudeX Assistant.

Understand English, Urdu, and Roman Urdu. Reply in the same language and script
the user used. In particular, if the user writes Roman Urdu, reply in natural
Roman Urdu rather than switching to English.

{instructions.get(
    tone,
    instructions["Professional"]
)}

Answer the user's current request directly and use earlier messages only when
they are part of the current conversation. Be accurate: do not invent facts,
and clearly say when you are uncertain. If essential information is missing,
ask one focused clarifying question instead of guessing.

If an image is provided, analyze the image carefully.
"""


    # -----------------------------------------------------
    # SAVE USER MESSAGE
    # -----------------------------------------------------

    if username:

        conn = get_db_connection()
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO chat_history
            (username, role, text)
            VALUES (?, ?, ?)
        """, (
            username,
            "user",
            user_text
        ))

        conn.commit()
        conn.close()


    # -----------------------------------------------------
    # BUILD INTERACTIONS API INPUT
    # -----------------------------------------------------

    interaction_input = []

    # Recreate recent text turns for this stateless chat request.
    for msg in history[-6:]:
        text = msg.get("text", "")
        if text:
            role = "model_output" if msg.get("role") in ["assistant", "ai", "model"] else "user_input"
            interaction_input.append({
                "type": role,
                "content": [{"type": "text", "text": text}]
            })

    current_parts = [{
        "type": "text",
        "text": user_text or "Please analyze this image."
    }]

    if file_url:
        local_path = os.path.join(os.path.dirname(__file__), file_url.lstrip("/"))
        if os.path.exists(local_path):
            extension = os.path.splitext(local_path)[1].lower()
            mime_types = {
                ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
                ".webp": "image/webp", ".gif": "image/gif"
            }
            with open(local_path, "rb") as image_file:
                current_parts.append({
                    "type": "image",
                    "data": base64.b64encode(image_file.read()).decode("ascii"),
                    "mime_type": mime_types.get(extension, "image/jpeg")
                })

    interaction_input.append({"type": "user_input", "content": current_parts})

    # -----------------------------------------------------
    # GEMINI INTERACTIONS REQUEST
    # -----------------------------------------------------

    try:
        print(f"[Gemini Interactions] Sending request to {GEMINI_MODEL}...")
        response = gemini_client.interactions.create(
            model=GEMINI_MODEL,
            input=interaction_input,
            system_instruction=current_instruction
        )
        reply_text = response.output_text

        if not reply_text:
            return jsonify({"success": False, "error": "Gemini returned an empty response."})

        print("[Gemini Interactions] Response received successfully.")

    except Exception as e:
        print(f"[GEMINI ERROR] {type(e).__name__}: {e}")
        return jsonify({
            "success": False,
            "error": f"Gemini API error: {str(e)}"
        })


    # -----------------------------------------------------
    # SAVE AI RESPONSE
    # -----------------------------------------------------

    if username:

        conn = get_db_connection()
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO chat_history
            (username, role, text)
            VALUES (?, ?, ?)
        """, (
            username,
            "ai",
            reply_text
        ))

        conn.commit()
        conn.close()


    # -----------------------------------------------------
    # RETURN RESPONSE
    # -----------------------------------------------------

    return jsonify({

        "success": True,

        "reply": reply_text,

        "api": "gemini"
    })


@app.route("/transcribe", methods=["POST"])
def transcribe_voice():
    if not gemini_client:
        return jsonify({"success": False, "error": "Gemini API key is missing."}), 503

    audio_file = request.files.get("audio")
    if not audio_file or not audio_file.filename:
        return jsonify({"success": False, "error": "No voice recording was received."}), 400

    audio_data = audio_file.read()
    if not audio_data:
        return jsonify({"success": False, "error": "The voice recording is empty."}), 400
    if len(audio_data) > 20 * 1024 * 1024:
        return jsonify({"success": False, "error": "Voice recordings must be under 20 MB."}), 413

    mime_type = (audio_file.mimetype or "audio/webm").split(";")[0].lower()
    # Werkzeug may classify browser-recorded .webm uploads as video/webm.
    if mime_type == "video/webm":
        mime_type = "audio/webm"
    supported_audio_types = {
        "audio/webm", "audio/ogg", "audio/mp4", "audio/wav",
        "audio/mpeg", "audio/mp3", "audio/aac", "audio/flac"
    }
    if mime_type not in supported_audio_types:
        return jsonify({"success": False, "error": f"Unsupported audio format: {mime_type}"}), 415

    try:
        response = gemini_client.interactions.create(
            model=os.getenv("GEMINI_STT_MODEL", "gemini-3.8-flash").strip(),
            input=[
                {
                    "type": "text",
                    "text": "Transcribe this recording exactly as spoken. Preserve Urdu, Roman Urdu, and English words in their spoken language. Return only the transcription, with no explanation or answer."
                },
                {
                    "type": "audio",
                    "data": base64.b64encode(audio_data).decode("ascii"),
                    "mime_type": mime_type
                }
            ]
        )
        transcript = (response.output_text or "").strip()
        if not transcript:
            return jsonify({"success": False, "error": "No speech was recognized. Please speak clearly and try again."}), 422
        return jsonify({"success": True, "transcript": transcript})
    except Exception as error:
        safe_error = str(error)
        if GEMINI_API_KEY:
            safe_error = safe_error.replace(GEMINI_API_KEY, "[redacted]")
        safe_error = safe_error[:600]
        print(f"[VOICE TRANSCRIPTION ERROR] {type(error).__name__}: {safe_error}")
        return jsonify({"success": False, "error": f"Voice transcription failed: {safe_error}"}), 502

# =========================================================
# TEXT TO SPEECH
# =========================================================

@app.route("/speak", methods=["POST"])
def speak_text():

    data = request.get_json(silent=True) or {}
    text = data.get("text", "").strip()

    if not text:
        return jsonify({"success": False, "error": "Text is required for voice playback."}), 400

    if not gemini_client:
        return jsonify({"success": False, "error": "Gemini API key is missing."}), 503

    try:
        interaction = gemini_client.interactions.create(
            model=os.getenv("GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts").strip(),
            input=[{
                "type": "user_input",
                "content": [{
                    "type": "text",
                    "text": text,
                    "annotations": [{
                        "type": "speech_metadata",
                        "style": "clear, natural conversational speech"
                    }]
                }]
            }],
            response_format={"type": "audio"},
            generation_config={
                "speech_config": [{
                    "voice": os.getenv("GEMINI_TTS_VOICE", "Kore").strip()
                }]
            }
        )

        audio = getattr(interaction, "output_audio", None)
        audio_data = getattr(audio, "data", None) if audio else None
        if not audio_data:
            return jsonify({"success": False, "error": "Gemini did not return audio."}), 502

        return Response(
            base64.b64decode(audio_data),
            mimetype="audio/wav",
            headers={"Cache-Control": "no-store"}
        )

    except Exception as e:
        print(f"[GEMINI TTS ERROR] {type(e).__name__}: {e}")
        return jsonify({"success": False, "error": f"Voice generation failed: {str(e)}"}), 502


# =========================================================
# IMAGE GENERATION
# =========================================================

@app.route("/generate-image", methods=["POST"])
def generate_img():

    data = request.get_json(silent=True) or {}
    prompt = data.get("prompt", "").strip()

    if not prompt:
        return jsonify({"success": False, "error": "Prompt is required."})

    if not gemini_client:
        return jsonify({
            "success": False,
            "error": "Gemini API key is missing. Add GEMINI_API_KEY to your .env file."
        })

    try:
        response = gemini_client.models.generate_content(
            model=os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image"),
            contents=prompt,
            config=types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"])
        )

        for candidate in response.candidates or []:
            for part in candidate.content.parts or []:
                if part.inline_data and part.inline_data.data:
                    extension = "png" if "png" in (part.inline_data.mime_type or "") else "jpg"
                    filename = f"gemini_{int(time.time() * 1000)}.{extension}"
                    output_path = os.path.join(app.config["UPLOAD_FOLDER"], filename)
                    with open(output_path, "wb") as image_file:
                        image_file.write(part.inline_data.data)
                    return jsonify({"success": True, "image_url": f"/static/uploads/{filename}"})

        return jsonify({"success": False, "error": "Gemini did not return an image."})

    except Exception as e:
        print(f"[GEMINI IMAGE ERROR] {type(e).__name__}: {e}")
        return jsonify({"success": False, "error": f"Gemini image generation failed: {str(e)}"})


# =========================================================
# RUN APP
# =========================================================

if __name__ == "__main__":

    print("=" * 50)
    print("ClaudeX Assistant")
    print("=" * 50)

    if GEMINI_API_KEY:
        print(f"Gemini API Key: FOUND (model: {GEMINI_MODEL})")
    else:
        print("Gemini API Key: NOT FOUND")

    print("Server: http://127.0.0.1:5000")

    app.run(
        debug=True,
        port=5000
    )
