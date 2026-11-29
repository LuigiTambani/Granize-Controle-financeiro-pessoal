import { ApiError, ensureSchema, errorResponse, getD1, runtimeString, sha256 } from "../../_lib/server";
import { normalizeWhatsAppPhone, requireActiveWhatsAppAccess, subscriptionAllowsBot } from "../_lib/whatsapp-access";
import { subscriptionRow, stripeMode } from "../../_lib/stripe";
import { effectiveSubscription } from "../../../lib/billing";
import { whatsappWelcome } from "../../../lib/bot-messages";

export async function POST(request: Request) {
  try {
    const expected = runtimeString("N8N_SHARED_SECRET");
    if (!expected || request.headers.get("x-granize-secret") !== expected) throw new ApiError(401, "Integração não autorizada.");
    await ensureSchema();
    const payload = await request.json() as { phone?: string; text?: string; instanceName?: string };
    const phone = normalizeWhatsAppPhone(payload.phone || "");
    const text = String(payload.text || "").trim();
    const siteUrl = runtimeString("APP_URL") || "https://granize.netlify.app";
    if (phone.length < 12 || phone.length > 13) throw new ApiError(400, "Número do WhatsApp inválido.");

    const db = getD1();
    const bot = await db.prepare("SELECT instance_name AS instanceName FROM whatsapp_bot_connections WHERE id = 'primary'").first<{ instanceName: string }>();
    if (bot && payload.instanceName && bot.instanceName !== payload.instanceName) throw new ApiError(403, "Instância não autorizada.");

    const codeMatch = text.toUpperCase().match(/^\s*(?:VINCULAR|CONECTAR)\s+([A-Z2-9]{8})\s*$/);
    if (codeMatch) {
      const token = await db.prepare(`
        SELECT tokens.id, tokens.user_id AS userId, users.full_name AS fullName
        FROM whatsapp_link_tokens AS tokens
        JOIN users ON users.id = tokens.user_id
        WHERE tokens.token_hash = ? AND tokens.used_at IS NULL AND tokens.expires_at > ?
      `).bind(await sha256(codeMatch[1]), new Date().toISOString()).first<{ id: string; userId: string; fullName: string }>();
      if (!token) return Response.json({ authorized: false, action: "link_invalid", responseText: "Esse código expirou ou já foi utilizado. Gere um novo QR Code no painel da Granize." });
      const subscription = effectiveSubscription(await subscriptionRow(token.userId), stripeMode());
      if (!subscriptionAllowsBot(subscription.status)) {
        return Response.json({ authorized: false, action: "subscription_inactive", responseText: "Seu acesso ao bot não está ativo. Entre no painel da Granize para escolher ou renovar seu plano." });
      }
      const occupied = await db.prepare("SELECT user_id AS userId FROM whatsapp_user_links WHERE phone = ? AND user_id <> ?").bind(phone, token.userId).first();
      if (occupied) return Response.json({ authorized: false, action: "phone_in_use", responseText: "Este número já está conectado a outra conta Granize. Desconecte-o no perfil da conta anterior e tente novamente." });
      await db.batch([
        db.prepare(`INSERT INTO whatsapp_user_links (user_id, phone, verified_at, updated_at)
          VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone, verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP`)
          .bind(token.userId, phone),
        db.prepare("UPDATE whatsapp_link_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?").bind(token.id),
        db.prepare("UPDATE whatsapp_link_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL").bind(token.userId),
      ]);
      return Response.json({
        authorized: false,
        action: "link_success",
        userId: token.userId,
        responseText: whatsappWelcome(token.fullName, siteUrl),
      });
    }

    const access = await requireActiveWhatsAppAccess(phone);
    if (!access.allowed) {
      const responseText = access.reason === "subscription_inactive"
        ? `Seu acesso ao bot não está ativo. Confira sua conta no site: ${siteUrl}. Nenhum lançamento foi registrado.`
        : `👋 Olá! Sou a Granize, seu assistente de finanças e lista de compras.\n\nPara começar:\n1. Entre na sua conta em ${siteUrl}.\n2. Abra “Conectar WhatsApp” no painel.\n3. Leia seu QR Code ou abra a conversa e envie a mensagem VINCULAR com o código temporário.\n\nNão envie sua senha por aqui. Depois do vínculo, vou explicar como registrar gastos, receitas e produtos.`;
      return Response.json({ authorized: false, action: access.reason, responseText });
    }
    return Response.json({ authorized: true, action: "continue", userId: access.access.userId, fullName: access.access.fullName });
  } catch (error) {
    return errorResponse(error);
  }
}
