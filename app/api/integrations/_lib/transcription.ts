type Config = { groqKey?: string; whisperUrl?: string; whisperModel?: string };
export class TranscriptionError extends Error {}

export async function transcribeAudio(bytes: Uint8Array, mime: string, fileName: string, config: Config, request: typeof fetch = fetch) {
  const useGroq = Boolean(config.groqKey);
  if (!useGroq && !config.whisperUrl) throw new TranscriptionError("A transcrição de áudio ainda não está disponível. Envie o lançamento por texto por enquanto.");
  const url = useGroq ? "https://api.groq.com/openai/v1/audio/transcriptions" : `${config.whisperUrl!.replace(/\/+$/, "")}/v1/audio/transcriptions`;
  const form = new FormData();
  form.append("file", new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime }), fileName);
  form.append("language", "pt");
  form.append("model", useGroq ? "whisper-large-v3" : config.whisperModel || "Systran/faster-whisper-small");
  form.append("response_format", useGroq ? "verbose_json" : "json");
  let response: Response;
  try {
    response = await request(url, { method: "POST", headers: useGroq ? { Authorization: `Bearer ${config.groqKey}` } : {}, body: form, redirect: "error", signal: AbortSignal.timeout(35000) });
  } catch { throw new TranscriptionError("Não consegui processar o áudio agora. Tente novamente em instantes ou envie o lançamento por texto."); }
  if (response.status === 429) throw new TranscriptionError("O limite temporário de áudios foi atingido. Tente mais tarde ou envie o lançamento por texto. Nada foi registrado.");
  if (!response.ok) throw new TranscriptionError("Não consegui transcrever esse áudio. Tente gravar novamente ou envie o lançamento por texto. Nada foi registrado.");
  const result = await response.json().catch(() => ({})) as { text?: unknown; segments?: { no_speech_prob?: number; avg_logprob?: number }[] };
  const text = typeof result.text === "string" ? result.text.trim() : "";
  if (!text || (result.segments?.length && result.segments.every(segment => (segment.no_speech_prob ?? 0) > 0.7 || (segment.avg_logprob ?? 0) < -1.2))) throw new TranscriptionError("Não entendi o áudio com segurança. Grave novamente, falando perto do microfone, ou envie por texto. Nada foi registrado.");
  return text;
}
