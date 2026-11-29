import { ApiError, errorResponse, normalizeEvolutionUrl, runtimeString } from "../../_lib/server";
import { requireActiveWhatsAppAccess } from "../_lib/whatsapp-access";
import { transcribeAudio, TranscriptionError } from "../_lib/transcription";

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

function decodeBase64(value: string) {
  const clean = value.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  const estimatedBytes = Math.floor(clean.length * 0.75);
  if (!clean || estimatedBytes > MAX_AUDIO_BYTES) throw new ApiError(413, "O áudio é muito grande. Envie um áudio de até 15 MB.");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function POST(request: Request) {
  try {
    const expected = runtimeString("N8N_SHARED_SECRET");
    if (!expected || request.headers.get("x-granize-secret") !== expected) throw new ApiError(401, "Integração não autorizada.");

    const payload = await request.json() as { instanceName?: string; phone?: string; message?: Record<string, unknown> };
    if (!payload.instanceName || !payload.message || !payload.phone) throw new ApiError(400, "Mensagem de áudio incompleta.");
    const access = await requireActiveWhatsAppAccess(payload.phone);
    if (!access.allowed) throw new ApiError(403, "WhatsApp não autorizado.");

    const evolutionUrl = normalizeEvolutionUrl(runtimeString("EVOLUTION_API_URL"));
    const evolutionKey = runtimeString("EVOLUTION_API_KEY");
    const whisperUrl = normalizeEvolutionUrl(runtimeString("WHISPER_API_URL"));
    const groqKey = runtimeString("GROQ_API_KEY");
    if (!evolutionUrl || !evolutionKey) throw new ApiError(503, "A conexão do WhatsApp não está disponível agora.");
    if (!groqKey && !whisperUrl) throw new TranscriptionError("A transcrição de áudio ainda não está disponível. Envie o lançamento por texto por enquanto.");

    const mediaResponse = await fetch(`${evolutionUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(payload.instanceName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: evolutionKey },
      body: JSON.stringify({ message: payload.message }),
      signal: AbortSignal.timeout(15000),
    });
    const media = await mediaResponse.json().catch(() => ({})) as Record<string, unknown>;
    if (!mediaResponse.ok) throw new ApiError(502, "Não foi possível baixar o áudio do WhatsApp. Tente enviar novamente.");

    const base64 = typeof media.base64 === "string" ? media.base64 : "";
    const mimeType = typeof media.mimetype === "string" && media.mimetype.startsWith("audio/") ? media.mimetype : "audio/ogg";
    const fileName = typeof media.fileName === "string" && media.fileName ? media.fileName : "audio-whatsapp.ogg";
    const bytes = decodeBase64(base64);
    const text = await transcribeAudio(bytes, mimeType, fileName, { groqKey, whisperUrl, whisperModel: runtimeString("WHISPER_MODEL") });

    return Response.json({ text });
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return errorResponse(error);
    const message = error instanceof TranscriptionError || error instanceof ApiError ? error.message : "Não consegui processar o áudio. Tente novamente ou envie o lançamento por texto. Nada foi registrado.";
    return Response.json({ text: "", transcriptionError: message }, { headers: { "Cache-Control": "no-store" } });
  }
}
