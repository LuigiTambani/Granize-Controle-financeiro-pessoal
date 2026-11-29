import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { fetchSession, startupView } from "../app/lib/session-state.ts";
import { registrationDetails } from "../app/lib/registration.ts";

test("atualizar a página mantém a conta autenticada na visão geral", () => {
  assert.equal(startupView(true, new URLSearchParams()), "dashboard");
  assert.equal(startupView(false, new URLSearchParams()), "landing");
  assert.equal(startupView(true, new URLSearchParams("google=success&complete_profile=1")), "dashboard");
  assert.equal(startupView(true, new URLSearchParams("continue_checkout=1&plan=pro")), "plans");
  assert.equal(startupView(false, new URLSearchParams("google=failed")), "auth");
});
test("falha temporária não equivale a logout e a sessão pode se recuperar", async () => {
  let calls = 0;
  const session = await fetchSession(async (_url, options) => {
    assert.equal(options.credentials, "same-origin"); assert.equal(options.cache, "no-store");
    return ++calls === 1 ? new Response("erro", { status: 503 }) : Response.json({ authenticated: true });
  });
  assert.equal(session.authenticated, true); assert.equal(calls, 2);
  await assert.rejects(fetchSession(async () => new Response("erro", { status: 500 })));
  assert.equal((await fetchSession(async () => Response.json({ authenticated: false }))).authenticated, false);
  await assert.rejects(fetchSession(async () => Response.json({})));
});
test("cadastro exige telefone e aceite explícito de ambas as políticas", () => {
  const payload = { fullName: "Pessoa Teste", phone: "(47) 99999-1234", acceptTerms: true, acceptPrivacy: true };
  assert.equal(registrationDetails(payload).phone, payload.phone);
  for (const invalid of [{ phone: "1" }, { phone: "" }, { acceptTerms: false }, { acceptPrivacy: false }, { acceptTerms: "true" }, { fullName: "" }]) assert.throws(() => registrationDetails({ ...payload, ...invalid }));
});
test("cadastro completo é salvo sem reabrir configuração de perfil", async () => {
  const root = new URL("../", import.meta.url);
  const register = await readFile(new URL("app/api/auth/register/route.ts", root), "utf8");
  assert.match(register, /phone, onboarding_completed, profile_completed, terms_accepted_at, privacy_accepted_at/);
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.doesNotMatch(page, /setPromptProfileCompletion/);
  assert.match(page, /finalizeSignup: true/);
  assert.match(page, /<SignupCompletion/);
  const me = await readFile(new URL("app/api/me/route.ts", root), "utf8");
  const minimal = me.slice(me.indexOf("if (payload.finalizeSignup)"), me.indexOf("const fullName = payload"));
  assert.match(minimal, /WHERE id = \?/);
  assert.doesNotMatch(minimal, /monthly_budget_cents|email_notifications|whatsapp_user_links/);
});
