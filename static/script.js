let currentUser = null;
let chatHistory = [];
let isVoiceMode = false;
let activeAudio = null;
let recognition = null;
let selectedFile = null;
let isRecordingInput = false;
let voiceFinalTranscript = '';
let voiceSendTimer = null;
let voiceSendAfterStop = false;
let voiceRecorder = null;
let voiceStream = null;
let voiceChunks = [];
let voiceAudioContext = null;
let voiceAnalyser = null;
let voiceMonitorFrame = null;
let isTranscribingVoice = false;
let voiceSubmissionPending = false;
let isSendingMessage = false;

// Initialize Speech Recognition
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'ur-PK';

    recognition.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
                finalTranscript += transcript;
            } else {
                interimTranscript += transcript;
            }
        }

        const input = document.getElementById('user-input');
        if ((isRecordingInput || voiceSendAfterStop) && input) {
            // Keep waiting while speech is still changing, then send the completed phrase.
            clearTimeout(voiceSendTimer);
            voiceFinalTranscript += finalTranscript;
            input.value = `${voiceFinalTranscript}${interimTranscript ? ` ${interimTranscript}` : ''}`.trimStart();
            if (isRecordingInput && finalTranscript) {
                voiceSendTimer = setTimeout(() => {
                    if (!isRecordingInput || !input.value.trim()) return;
                    stopVoiceRecording();
                    sendMessage();
                }, 1200);
            }
        } else if (isVoiceMode && finalTranscript && input) {
            input.value = finalTranscript;
            sendMessage();
        }
    };

    recognition.onend = () => {
        if (voiceSendAfterStop) {
            voiceSendAfterStop = false;
            const input = document.getElementById('user-input');
            if (input && input.value.trim()) sendMessage();
            else showNotification('No speech was detected. Please try again.', 'error');
            return;
        }

        if (isRecordingInput) {
            // Speech services can end a session after silence; keep the mic active.
            setTimeout(() => {
                if (!isRecordingInput) return;
                try {
                    recognition.start();
                } catch (error) {
                    console.error('Could not restart speech recognition:', error);
                    stopVoiceRecording();
                }
            }, 250);
        }
    };

    recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported', 'language-unavailable', 'network'].includes(event.error)) {
            stopVoiceRecording();
            const errorMessage = {
                'audio-capture': 'No microphone was found. Check your microphone connection.',
                'language-not-supported': 'Urdu speech recognition is not supported by this browser.',
                'language-unavailable': 'Urdu speech recognition is unavailable. Check your browser language support.',
                network: 'Speech recognition needs an internet connection. Check your connection and try again.'
            }[event.error] || 'Microphone access is blocked. Please allow microphone permissions.';
            showNotification(errorMessage, 'error');
        }
        // no-speech is temporary: onend will restart recognition while recording.
    };
}

// ============= AUTH FUNCTIONS =============
function toggleAuth() {
    const loginForm = document.getElementById('login-form');
    const signupForm = document.getElementById('signup-form');
    const title = document.querySelector('.auth-card h2');

    if (loginForm.style.display === 'none') {
        loginForm.style.display = 'block';
        signupForm.style.display = 'none';
        title.innerText = 'Welcome Back';
    } else {
        loginForm.style.display = 'none';
        signupForm.style.display = 'block';
        title.innerText = '';
    }
}

async function handleLogin() {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value.trim();

    if (!username || !password) {
        showNotification('Please enter both username and password.', 'error');
        return;
    }

    try {
        const response = await fetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();
        if (data.success) {
            currentUser = data.username;
            document.getElementById('auth-container').style.display = 'none';
            document.getElementById('app-container').style.display = 'flex';
            document.getElementById('display-username').innerText = currentUser;
            fetchHistory();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (err) {
        showNotification('Connection error. Make sure the server is running.', 'error');
    }
}

async function handleSignup() {
    const username = document.getElementById('signup-username').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const password = document.getElementById('signup-password').value.trim();

    if (!username || !email || !password) {
        showNotification('Please fill in all fields.', 'error');
        return;
    }

    try {
        const response = await fetch('/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });

        const data = await response.json();
        showNotification(data.message, data.success ? 'success' : 'error');
        if (data.success) toggleAuth();
    } catch (err) {
        showNotification('Connection error. Make sure the server is running.', 'error');
    }
}

function handleLogout() {
    currentUser = null;
    chatHistory = [];
    document.getElementById('auth-container').style.display = 'flex';
    document.getElementById('app-container').style.display = 'none';
    document.getElementById('chat-messages').innerHTML = `
        <div class="msg ai glass-msg">
            <p>Hello! I'm ClaudeX Assistant. How can I help you today? You can now upload images 🖼️ or ask me to "generate [prompt]"! ✨</p>
        </div>`;
}

// ============= FILE HANDLING =============
function handleFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        selectedFile = file;
        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('file-preview').src = e.target.result;
            document.getElementById('preview-container').style.display = 'flex';
        };
        reader.readAsDataURL(file);
    }
}

function clearPreview() {
    selectedFile = null;
    document.getElementById('file-input').value = '';
    document.getElementById('preview-container').style.display = 'none';
}

async function uploadFile() {
    if (!selectedFile) return null;
    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        return data.success ? data.url : null;
    } catch (err) {
        console.error('Upload error:', err);
        return null;
    }
}

// ============= VOICE INPUT (server transcription) =============
function toggleInputVoice() {
    if (isTranscribingVoice || voiceSubmissionPending) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        showNotification('Voice recording is not supported in this browser. Try Chrome or Edge.', 'error');
        return;
    }

    if (isRecordingInput) {
        stopVoiceRecording(true);
    } else {
        startVoiceRecording();
    }
}

async function startVoiceRecording() {
    if (isRecordingInput || isTranscribingVoice || voiceSubmissionPending) return;

    isRecordingInput = true;
    voiceChunks = [];
    const micBtn = document.getElementById('input-mic-btn');
    const voiceOverlay = document.getElementById('voice-overlay');
    const input = document.getElementById('user-input');
    const status = voiceOverlay?.querySelector('.voice-status-text');

    micBtn?.classList.add('recording');
    voiceOverlay?.classList.add('active');
    if (status) status.textContent = 'Listening...';
    if (input) {
        input.placeholder = 'Listening...';
        input.value = '';
    }

    try {
        voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!isRecordingInput) {
            voiceStream.getTracks().forEach(track => track.stop());
            voiceStream = null;
            return;
        }

        const mimeType = [
            'audio/webm;codecs=opus',
            'audio/ogg;codecs=opus',
            'audio/mp4'
        ].find(type => MediaRecorder.isTypeSupported(type));
        voiceRecorder = mimeType
            ? new MediaRecorder(voiceStream, { mimeType })
            : new MediaRecorder(voiceStream);

        voiceRecorder.ondataavailable = event => {
            if (event.data?.size) voiceChunks.push(event.data);
        };
        voiceRecorder.onerror = () => {
            stopVoiceRecording(false);
            showNotification('Could not record audio. Check microphone permissions and try again.', 'error');
        };
        voiceRecorder.onstop = transcribeVoiceRecording;
        voiceRecorder.start();
        monitorVoiceSilence();
    } catch (error) {
        console.error('Microphone recording failed:', error);
        isRecordingInput = false;
        micBtn?.classList.remove('recording');
        voiceOverlay?.classList.remove('active');
        if (input) input.placeholder = 'Ask ClaudeX Assistant';
        voiceStream?.getTracks().forEach(track => track.stop());
        voiceStream = null;
        showNotification('Could not access the microphone. Allow microphone permission and try again.', 'error');
    }
}

function monitorVoiceSilence() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !voiceStream) return;

    voiceAudioContext = new AudioContextClass();
    voiceAnalyser = voiceAudioContext.createAnalyser();
    voiceAnalyser.fftSize = 2048;
    voiceAudioContext.createMediaStreamSource(voiceStream).connect(voiceAnalyser);
    voiceAudioContext.resume().catch(() => {});

    const samples = new Uint8Array(voiceAnalyser.fftSize);
    let speechDetected = false;
    let silenceStartedAt = null;
    const checkLevel = () => {
        if (!isRecordingInput || !voiceAnalyser) return;
        voiceAnalyser.getByteTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) {
            const normalized = (sample - 128) / 128;
            energy += normalized * normalized;
        }
        const volume = Math.sqrt(energy / samples.length);
        if (volume > 0.025) {
            speechDetected = true;
            silenceStartedAt = null;
        } else if (speechDetected) {
            silenceStartedAt ??= performance.now();
            if (performance.now() - silenceStartedAt >= 1400) {
                stopVoiceRecording(true);
                return;
            }
        }
        voiceMonitorFrame = requestAnimationFrame(checkLevel);
    };
    checkLevel();
}
function stopVoiceRecording(sendTranscript = false) {
    if (!isRecordingInput) return;
    const wasRecording = isRecordingInput;
    voiceSubmissionPending = sendTranscript;
    if (voiceMonitorFrame !== null) cancelAnimationFrame(voiceMonitorFrame);
    voiceMonitorFrame = null;
    const audioContext = voiceAudioContext;
    voiceAudioContext = null;
    voiceAnalyser = null;
    audioContext?.close().catch(() => {});
    isRecordingInput = false;

    const micBtn = document.getElementById('input-mic-btn');
    const voiceOverlay = document.getElementById('voice-overlay');
    const input = document.getElementById('user-input');
    const status = voiceOverlay?.querySelector('.voice-status-text');
    micBtn?.classList.remove('recording');

    if (sendTranscript) {
        voiceOverlay?.classList.add('active');
        if (status) status.textContent = 'Transcribing...';
    } else {
        voiceOverlay?.classList.remove('active');
        if (input) input.placeholder = 'Ask ClaudeX Assistant';
    }

    if (voiceRecorder && voiceRecorder.state !== 'inactive') {
        voiceRecorder.stop();
    } else {
        voiceStream?.getTracks().forEach(track => track.stop());
        voiceStream = null;
        voiceRecorder = null;
        voiceSubmissionPending = false;
        if (wasRecording && sendTranscript) {
            voiceOverlay?.classList.remove('active');
            showNotification('No audio was recorded. Please try again.', 'error');
        }
    }
}

async function transcribeVoiceRecording() {
    if (!voiceSubmissionPending || isTranscribingVoice) {
        voiceStream?.getTracks().forEach(track => track.stop());
        voiceStream = null;
        voiceRecorder = null;
        voiceChunks = [];
        return;
    }

    isTranscribingVoice = true;
    const recorder = voiceRecorder;
    const stream = voiceStream;
    voiceRecorder = null;
    voiceStream = null;
    stream?.getTracks().forEach(track => track.stop());

    const input = document.getElementById('user-input');
    const blob = new Blob(voiceChunks, { type: recorder?.mimeType || voiceChunks[0]?.type || 'audio/webm' });
    voiceChunks = [];

    try {
        if (!blob.size) throw new Error('No audio was recorded. Please try again.');

        const formData = new FormData();
        const extension = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'mp4' : 'webm';
        formData.append('audio', blob, `voice.${extension}`);

        const response = await fetch('/transcribe', { method: 'POST', body: formData });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success || typeof data.transcript !== 'string' || !data.transcript.trim()) {
            throw new Error(data.error || `Transcription request failed (${response.status}).`);
        }

        const transcript = data.transcript.trim();
        input.value = transcript;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        console.info('Voice transcript received; submitting chat message.');
        await new Promise(resolve => setTimeout(resolve, 250));
        await sendMessage();
    } catch (error) {
        console.error('Voice transcription/submission failed:', error);
        showNotification(error.message || 'Voice transcription failed. Please try again.', 'error');
    } finally {
        isTranscribingVoice = false;
        voiceSubmissionPending = false;
        document.getElementById('voice-overlay')?.classList.remove('active');
        if (input) input.placeholder = 'Ask ClaudeX Assistant';
    }
}
// ============= CHAT FUNCTIONS =============
async function sendMessage() {
    if (isSendingMessage) {
        console.warn('Duplicate send ignored while a message is in flight.');
        return;
    }
    const input = document.getElementById('user-input');
    const text = input.value.trim();
    if (!text && !selectedFile) return;

    isSendingMessage = true;
    const sendButton = document.getElementById('send-msg-btn');
    if (sendButton) sendButton.disabled = true;
    try {
    // Stop voice if recording
    if (isRecordingInput) {
        stopVoiceRecording();
    }

    let fileUrl = null;
    if (selectedFile) {
        fileUrl = await uploadFile();
    }

    // Check for Image Generation Command
    if (text.toLowerCase().startsWith('generate ')) {
        const prompt = text.substring(9).trim();
        appendMessage('user', text, fileUrl);
        clearPreview();
        input.value = '';

        // Show loading
        const loadingId = showLoading();

        try {
            const response = await fetch('/generate-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt })
            });
            const data = await response.json();
            removeLoading(loadingId);

            if (data.success) {
                appendMessage('ai', `I've generated this for you: "${prompt}"`, data.image_url);
            } else {
                appendMessage('ai', `❌ Sorry, I couldn't generate the image: ${data.error || 'Unknown error'}`, null);
            }
        } catch (err) {
            removeLoading(loadingId);
            appendMessage('ai', `❌ Connection error: Could not reach the server. Please make sure the server is running.`, null);
        }
        return;
    }

    appendMessage('user', text, fileUrl);
    clearPreview();
    input.value = '';

    // Show loading indicator
    const loadingId = showLoading();

    const tone = document.getElementById('tone-selector').value;

    try {
        const response = await fetch('/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, history: chatHistory, file_url: fileUrl, tone, username: currentUser })
        });

        const data = await response.json();
        removeLoading(loadingId);

        if (data.success && data.reply) {
            appendMessage('ai', data.reply);
            chatHistory.push({ role: 'user', text });
            chatHistory.push({ role: 'ai', text: data.reply });
            speak(data.reply);
        } else if (data.error) {
            // Show error IN THE CHAT instead of just alert
            appendMessage('ai', `⚠️ ${data.error}`, null);
        } else {
            appendMessage('ai', '⚠️ ClaudeX Assistant received an empty response. Please try again.', null);
        }
    } catch (err) {
        removeLoading(loadingId);
        console.error('Chat error:', err);
        appendMessage('ai', `❌ Connection error: Could not reach the server. Please check if the server is running on port 5000.`, null);
    }
    } finally {
        isSendingMessage = false;
        if (sendButton) sendButton.disabled = false;
    }
}
function showLoading() {
    const container = document.getElementById('chat-messages');
    const loadingDiv = document.createElement('div');
    const id = 'loading-' + Date.now();
    loadingDiv.id = id;
    loadingDiv.className = 'msg ai glass-msg loading-msg';
    loadingDiv.innerHTML = `
        <div class="typing-indicator">
            <span></span>
            <span></span>
            <span></span>
        </div>
    `;
    container.appendChild(loadingDiv);
    container.scrollTop = container.scrollHeight;
    return id;
}

function removeLoading(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}

function appendMessage(role, text, imageUrl = null) {
    const container = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.className = `msg ${role} ${role === 'ai' ? 'glass-msg' : ''} fade-in-msg`;

    // Format the text: convert markdown-like formatting
    let formattedText = formatText(text);

    let content = `<p>${formattedText}</p>`;
    if (imageUrl) {
        content += `<img src="${imageUrl}" class="chat-img" alt="Chat media" loading="lazy">`;
    }

    div.innerHTML = content;

    if (role === 'ai' && text) {
        const speakButton = document.createElement('button');
        speakButton.type = 'button';
        speakButton.className = 'speak-btn';
        speakButton.textContent = '🔊 Read aloud';
        speakButton.title = 'Read this reply aloud';
        speakButton.addEventListener('click', () => speak(text, div));
        div.appendChild(speakButton);
    }

    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
}

function formatText(text) {
    if (!text) return '';
    // Convert **bold** to <strong>
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    // Convert *italic* to <em>
    text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
    // Convert newlines to <br>
    text = text.replace(/\n/g, '<br>');
    // Convert code blocks
    text = text.replace(/`(.*?)`/g, '<code>$1</code>');
    return text;
}

// ============= SPEECH OUTPUT =============
async function speak(text, messageElement = null) {
    const message = messageElement || [...document.querySelectorAll('#chat-messages .msg.ai:not(.loading-msg)')].at(-1);
    if (!message) return;

    const existingAudio = message.querySelector('audio.reply-audio');
    if (existingAudio && existingAudio.dataset.replyText === text) {
        if (activeAudio && activeAudio !== existingAudio) activeAudio.pause();
        activeAudio = existingAudio;
        existingAudio.currentTime = 0;
        try {
            await existingAudio.play();
        } catch (error) {
            showNotification('Voice is ready. Press Play on the audio player in the reply.', 'info');
        }
        return;
    }

    const button = message.querySelector('.speak-btn');
    if (button) {
        button.disabled = true;
        button.textContent = '⏳ Preparing voice...';
    }

    try {
        const response = await fetch('/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `Voice request failed (${response.status}).`);
        }

        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const player = document.createElement('audio');
        player.className = 'reply-audio';
        player.controls = true;
        player.preload = 'auto';
        player.src = audioUrl;
        player.dataset.replyText = text;

        if (existingAudio) {
            URL.revokeObjectURL(existingAudio.src);
            existingAudio.replaceWith(player);
        } else {
            message.appendChild(player);
        }

        if (activeAudio && activeAudio !== player) activeAudio.pause();
        activeAudio = player;
        if (button) button.textContent = '🔊 Replay voice';

        try {
            await player.play();
        } catch (error) {
            showNotification('Voice is ready. Press Play on the audio player in the reply.', 'info');
        }
    } catch (error) {
        console.error('Voice playback failed:', error);
        showNotification(error.message || 'Could not play the voice response.', 'error');
    } finally {
        if (button) button.disabled = false;
        if (button && button.textContent === '⏳ Preparing voice...') {
            button.textContent = '🔊 Read aloud';
        }
    }
}

// ============= HISTORY =============
async function fetchHistory() {
    try {
        const response = await fetch(`/history/${currentUser}`);
        const data = await response.json();
        if (data.success) {
            const list = document.getElementById('history-list');
            list.innerHTML = '';

            if (data.history.length === 0) {
                list.innerHTML = '<p class="no-history">No past conversations</p>';
                return;
            }

            // Show User messages as "session titles"
            const userMessages = data.history.filter(m => m.role === 'user');
            userMessages.reverse().slice(0, 10).forEach(msg => {
                const item = document.createElement('div');
                item.className = 'history-item';
                item.style.display = 'flex';
                item.style.justifyContent = 'space-between';
                item.style.alignItems = 'center';

                const textSpan = document.createElement('span');
                textSpan.innerText = msg.text;
                textSpan.style.flex = "1";
                textSpan.style.overflow = "hidden";
                textSpan.style.textOverflow = "ellipsis";
                textSpan.style.whiteSpace = "nowrap";
                textSpan.style.cursor = "pointer";
                textSpan.onclick = () => {
                    document.getElementById('user-input').value = msg.text;
                };

                const delBtn = document.createElement('button');
                delBtn.innerHTML = '🗑️';
                delBtn.title = "Delete record";
                delBtn.style.background = 'transparent';
                delBtn.style.border = 'none';
                delBtn.style.cursor = 'pointer';
                delBtn.style.marginLeft = '10px';
                delBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if(confirm("Are you sure you want to delete this record?")) {
                        await fetch(`/history/${msg.id}`, { method: 'DELETE' });
                        fetchHistory();
                    }
                };

                item.appendChild(textSpan);
                item.appendChild(delBtn);
                list.appendChild(item);
            });

            // History is shown separately; this screen starts a fresh conversation.
            chatHistory = [];

            // Keep the chat screen fresh with the welcome message
            const chatMessages = document.getElementById('chat-messages');
            chatMessages.innerHTML = `
                <div class="msg ai glass-msg">
                    <p>Hello! I'm ClaudeX Assistant. How can I help you today? You can now upload images 🖼️ or ask me to "generate [prompt]"! ✨</p>
                </div>`;
        }
    } catch (err) {
        console.error('Failed to fetch history:', err);
    }
}

// ============= VOICE MODE (Continuous) =============
function toggleVoiceMode() {
    if (!recognition) {
        showNotification('Speech recognition not supported in this browser.', 'error');
        return;
    }

    const btn = document.getElementById('voice-mode-btn');
    if (!isVoiceMode) {
        recognition.continuous = true;
        recognition.start();
        isVoiceMode = true;
        if (btn) {
            btn.classList.add('active');
            btn.style.color = '#ff4b4b';
        }
        document.querySelector('.status-dot').style.background = '#ff4b4b';
    } else {
        recognition.stop();
        isVoiceMode = false;
        if (btn) {
            btn.classList.remove('active');
            btn.style.color = 'white';
        }
        document.querySelector('.status-dot').style.background = '#00ff00';
    }
}

// ============= NOTIFICATION SYSTEM =============
function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existing = document.querySelector('.notification-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `notification-toast ${type}`;
    toast.innerHTML = `
        <span>${type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️'} ${message}</span>
        <button onclick="this.parentElement.remove()">×</button>
    `;
    document.body.appendChild(toast);

    // Auto-remove after 5 seconds
    setTimeout(() => {
        if (toast.parentElement) {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 300);
        }
    }, 5000);
}

function updateSettings() {
    console.log("Settings Updated");
}

