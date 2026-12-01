export interface TextToSpeechProvider {
  stream(
    text: string,
    voiceId: string,
    opts: { modelId: string; instructions?: string; signal?: AbortSignal },
  ): Promise<ReadableStream<Uint8Array>>;
}
