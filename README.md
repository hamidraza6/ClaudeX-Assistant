# ClaudeX AI Assistant

A Flask web app for text and voice conversations with ClaudeX Assistant. It uses Gemini for chat, voice transcription, speech playback, and image generation.

## Features

- Text chat with conversation history and response tones
- Voice input: record speech, transcribe it with Gemini, then automatically submit it to chat
- Image uploads for analysis and a `generate ...` image command
- Optional text-to-speech playback for assistant replies

## Stack

- **Backend:** Python, Flask, Flask-CORS
- **Frontend:** Jinja templates, HTML, CSS, and plain JavaScript
- **AI:** Google Gen AI Python SDK (`google-genai`)

## Requirements

- Python 3
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey)
- A modern browser for voice recording

## Setup

Clone the repository and enter its directory:

```bash
git clone <repository-url>
cd <repository-directory>
```

Create and activate a virtual environment:

```bash
python -m venv .venv
```

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

macOS/Linux:

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
python -m pip install -r requirements.txt
```

Create a `.env` file in the project directory:

```env
GEMINI_API_KEY=your_gemini_api_key_here

# Optional model settings; these match the current server defaults.
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_STT_MODEL=gemini-3.8-flash
GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
GEMINI_TTS_VOICE=Kore
GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
```

Keep `.env` private. Never put the API key in frontend code or commit it to GitHub.

Start the app:

```bash
python server.py
```

Open <http://127.0.0.1:5000>.

## Voice input

1. Click the microphone button and allow microphone access.
2. Speak. After speech is detected, a pause of about 1.4 seconds ends the recording; the Stop button can also end it manually.
3. The browser sends the recording to Flask's `/transcribe` endpoint. Flask normalizes browser WebM audio and sends it to Gemini for transcription.
4. The transcript is submitted through the existing `/chat` endpoint, and the assistant reply appears in the conversation.

Voice recording requires browser support for `getUserMedia` and `MediaRecorder`. Microphone access works on `localhost`/`127.0.0.1` or over HTTPS; browsers block it on most insecure remote HTTP origins.

See [Gemini API and voice setup](QUOTA_FIX_GUIDE.md) for the detailed voice workflow and troubleshooting steps.

## API routes

| Route | Purpose |
| --- | --- |
| `/chat` | Submit a text message to the existing chatbot |
| `/transcribe` | Transcribe a recorded voice clip |
| `/upload` | Upload an image or other supported chat file |
| `/generate-image` | Generate an image from a prompt |
| `/speak` | Generate spoken audio for a reply |
| `/history/<username>` | Read conversation history |

## Troubleshooting

- **Missing API key:** confirm `GEMINI_API_KEY` is set in `.env`, then restart Flask.
- **Microphone unavailable:** allow browser microphone permission and use localhost or HTTPS.
- **Transcription error:** check the Flask console for `[VOICE TRANSCRIPTION ERROR]`; confirm the server can reach Gemini and the configured model is enabled for the API key.
- **Old frontend behavior:** restart Flask after Python changes and hard-refresh the browser with **Ctrl+F5**.

## Verification

JavaScript and Python syntax checks passed. Mocked tests passed for the recording-to-transcription-to-chat flow, repeated voice messages, typed chat, empty audio rejection, unsupported browsers, and permission denial. A real microphone and live Gemini transcription were not available in the development environment and still require a manual browser check.

## Keep local data private

The repository includes local runtime files such as `.env`, `users.db`, uploads, and logs. They should remain untracked; see `.gitignore` before publishing the project.

## Screenshots

### Login / Signup
![Login and Signup](screenshots/image.png)

### AI Assistant Interface
![ClaudeX Assistant](screenshots/image1.png)

### Chat Interface
![Chat Interface](screenshots/image2.png)