import { ApiError, errorResponse, runtimeString } from "../../_lib/server";
import { requireActiveWhatsAppAccess } from "../_lib/whatsapp-access";
import { interpretFinancialMessage, type MessageInput } from "../../../lib/financial-message";

export async function POST(request: Request) {
  try {
    const expected = runtimeString("N8N_SHARED_SECRET");
    if (!expected || request.headers.get("x-granize-secret") !== expected) throw new ApiError(401, "Integração não autorizada.");
    const payload = await request.json() as MessageInput;
    if (typeof payload.text !== "string" || payload.text.length > 4000 || !payload.phone) throw new ApiError(400, "Mensagem inválida.");
    const access = await requireActiveWhatsAppAccess(payload.phone);
    if (!access.allowed) throw new ApiError(403, "WhatsApp não autorizado.");
    return Response.json(interpretFinancialMessage(payload));
  } catch (error) { return errorResponse(error); }
}
