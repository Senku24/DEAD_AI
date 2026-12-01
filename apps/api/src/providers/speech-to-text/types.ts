export interface SpeechToTextProvider {
  transcribe(audio: Blob, mime: string, signal?: AbortSignal): Promise<{ text: string }>;
}
