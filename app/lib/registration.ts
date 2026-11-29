export function registrationDetails(payload: { fullName?: unknown; phone?: unknown; acceptTerms?: unknown; acceptPrivacy?: unknown }) {
  const fullName = typeof payload.fullName === "string" ? payload.fullName.trim().slice(0, 100) : "";
  const phone = typeof payload.phone === "string" ? payload.phone.replace(/[^\d+() -]/g, "").trim().slice(0, 24) : "";
  const digits = phone.replace(/\D/g, "");
  if (fullName.length < 2) throw new Error("Informe seu nome completo.");
  if (digits.length < 10 || digits.length > 13) throw new Error("Informe um telefone válido com DDD.");
  if (payload.acceptTerms !== true || payload.acceptPrivacy !== true) throw new Error("Aceite os Termos de Uso e a Política de Privacidade para continuar.");
  return { fullName, phone };
}
