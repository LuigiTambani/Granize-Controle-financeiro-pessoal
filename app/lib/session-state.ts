export async function fetchSession<T extends { authenticated: boolean }>(fetcher: typeof fetch = fetch): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetcher("/api/me", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error("Não foi possível verificar sua sessão. Tente novamente.");
      const session = await response.json();
      if (typeof session?.authenticated !== "boolean") throw new Error("Resposta de sessão inválida.");
      return session as T;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
  throw new Error("Não foi possível verificar sua sessão.");
}

export function startupView(authenticated: boolean, params: URLSearchParams): "dashboard" | "plans" | "auth" | "landing" {
  if (authenticated) return params.get("continue_checkout") === "1" || params.get("view") === "plans" ? "plans" : "dashboard";
  if (params.get("google") === "account_missing") return "plans";
  return ["failed", "not_configured"].includes(params.get("google") || "") ? "auth" : "landing";
}
