# Gemini API and voice input setup

## Gemini API key

Create an API key in [Google AI Studio](https://aistudio.google.com/app/apikey). Put it in a `.env` file in the project directory:

```env
GEMINI_API_KEY=your_gemini_api_key_here
# Optional: defaults shown here
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_STT_MODEL=gemini-3.8-flash
GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
GEMINI_TTS_VOICE=Kore
GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
```

Do not commit `.env` or expose the API key in browser code.

## Install and start

```bash
python -m venv .venv
```

Activate the environment, then install and run:

```bash
python -m pip install -r requirements.txt
python server.py
```

Open <http://127.0.0.1:5000>. Restart Flask after Python changes and hard-refresh the page with **Ctrl+F5** after frontend changes.

## Voice workflow

The UI is served by Flask/Jinja and uses plain JavaScript. The microphone button records audio with `MediaRecorder`, avoiding the browser's remote `SpeechRecognition` service.

1. Click the microphone button and allow microphone access.
2. Speak. After speech is detected, about 1.4 seconds of silence stops recording; the Stop button also works.
3. The browser posts the WebM recording as multipart form data to `/transcribe`.
4. Flask normalizes uploads classified as `video/webm` to `audio/webm` and sends the audio to Gemini through the Interactions API.
5. The transcript is submitted to the existing `/chat` endpoint. Chat uses `GEMINI_MODEL`; transcription uses `GEMINI_STT_MODEL`.

Use a browser that supports `getUserMedia` and `MediaRecorder`. Microphone access requires localhost/127.0.0.1 or HTTPS. If transcription fails, inspect the Flask console for `[VOICE TRANSCRIPTION ERROR]` and check the Gemini API key, network access, and selected model.

## Verification status

Syntax checks and mocked frontend/backend workflow tests passed, including repeated voice submissions and normal typed chat. Real browser microphone capture and a live Gemini transcription were not available in the development environment; verify those manually in a browser.
