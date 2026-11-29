type Config = { groqKey?: string; whisperUrl?: string; whisperModel?: string };
export class TranscriptionError extends Error {}

function audioUploadFormat(bytes: Uint8Array, mime: string, fileName: string) {
  const startsWith = (signature: string, offset = 0) => bytes.length >= offset + signature.length && [...signature].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  const formats: Record<string, string> = { ogg: "audio/ogg", opus: "audio/opus", wav: "audio/wav", flac: "audio/flac", mp3: "audio/mpeg", mp4: "audio/mp4", m4a: "audio/mp4", webm: "audio/webm" };
  let extension: string | undefined;
  // WhatsApp may name an Ogg/Opus recording .oga, which Groq rejects.
  // Prefer the actual container, without re-encoding the recording.
  if (startsWith("OggS")) extension = "ogg";
  else if (startsWith("RIFF") && startsWith("WAVE", 8)) extension = "wav";
  else if (startsWith("fLaC")) extension = "flac";
  else if (startsWith("ID3") || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0)) extension = "mp3";
  else if (startsWith("ftyp", 4)) extension = "mp4";
  else if (startsWith("\x1a\x45\xdf\xa3")) extension = "webm";
  else if (startsWith("OpusHead")) extension = "opus";
  if (!extension) {
    const contentType = mime.split(";", 1)[0].trim().toLowerCase();
    const aliases: Record<string, string> = { "audio/ogg": "ogg", "application/ogg": "ogg", "audio/opus": "opus", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/flac": "flac", "audio/x-flac": "flac", "audio/mp3": "mp3", "audio/mpeg": "mp3", "audio/mp4": "mp4", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "video/mp4": "mp4", "audio/webm": "webm", "video/webm": "webm" };
    const sourceExtension = fileName.split(".").at(-1)?.toLowerCase();
    extension = aliases[contentType] || (sourceExtension === "oga" ? "ogg" : sourceExtension);
  }
  if (!extension || !formats[extension]) throw new TranscriptionError("Esse formato de áudio não é compatível. Grave uma mensagem de voz no WhatsApp ou envie o lançamento por texto. Nada foi registrado.");
  return { fileName: `audio-whatsapp.${extension}`, mime: formats[extension] };
}

export async function transcribeAudio(bytes: Uint8Array, mime: string, fileName: string, config: Config, request: typeof fetch = fetch) {
  const useGroq = Boolean(config.groqKey);
  if (!useGroq && !config.whisperUrl) throw new TranscriptionError("A transcrição de áudio ainda não está disponível. Envie o lançamento por texto por enquanto.");
  const url = useGroq ? "https://api.groq.com/openai/v1/audio/transcriptions" : `${config.whisperUrl!.replace(/\/+$/, "")}/v1/audio/transcriptions`;
  const upload = audioUploadFormat(bytes, mime, fileName);
  const form = new FormData();
  // Buffer.slice() can retain a larger backing allocation; copy only this view.
  form.append("file", new Blob([new Uint8Array(bytes).buffer], { type: upload.mime }), upload.fileName);
  form.append("language", "pt");
  form.append("model", useGroq ? "whisper-large-v3" : config.whisperModel || "Systran/faster-whisper-small");
  form.append("response_format", useGroq ? "verbose_json" : "json");
  if (useGroq) form.append("prompt", "Granize. Mensagens em português brasileiro sobre receitas, despesas, categorias e lista de compras. Valores em reais e centavos.");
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
