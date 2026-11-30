export function speechErrorMessage(code: string): string {
  switch (code) {
    case "network": return "The browser speech service failed (network). Microphone permission is separate. Start the local speech service with Docker Compose and retry; Brave can then transcribe locally.";
    case "service-not-allowed": return "This browser refused its speech-recognition service. Local transcription works independently of that service; start Docker Compose and retry.";
    case "not-allowed": return "Microphone or speech permission was denied. Allow microphone access for localhost and retry.";
    case "model-loading": return "The local speech model is downloading or loading. No order was sent. Wait until Local speech shows Ready, then tap बोल again.";
    case "model-unavailable": return "The local speech model could not load. Check Local speech readiness or Docker backend logs, then restart the speech service.";
    case "local-unavailable": return "The local speech service is required in every browser. Run docker compose up --build -d and wait for Local speech: Ready. WAHI does not send microphone audio to a remote recognizer.";
    case "unsupported": return "Speech recognition is unavailable. Use the local Docker speech service or a supported browser.";
    case "recording-unsupported": return "Audio recording is unavailable. Use a secure localhost/HTTPS page and allow microphone access.";
    case "speech-busy": return "The local speech service is handling another recording. Wait a moment and try again.";
    case "transcription-failed": return "The recording could not be transcribed by the local service. Check that it is running, then retry. No sample words were inserted.";
    case "transcription-timeout": return "Local transcription took longer than 30 seconds. Nothing was sent. Please retry a short sentence; check the speech service if it happens again.";
    case "audio-capture": return "Audio capture failed. Check that your microphone is connected and available to this browser.";
    case "audio-too-large": return "The recording was too large. Please speak one shorter instruction.";
    case "start-failed": return "The browser could not start speech recognition. Check microphone access or use the local speech service.";
    case "no-speech": return "No words were recognised. Check your microphone level, then tap बोल and speak. Nothing was sent.";
    case "aborted": return "Speech capture stopped before any words were recognised. Tap बोल to try again.";
    default: return `Speech capture failed (${code}). Nothing was sent. Check local speech readiness and retry.`;
  }
}
