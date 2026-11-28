import { readFile } from "node:fs/promises";

// Suporta a estrutura organizada do projeto e o ambiente local de desenvolvimento.
export async function readWhatsappWorkflow() {
  for (const path of [
    "../../infrastructure/docker/n8n/workflows/whatsapp-assistant.json",
    "../../infra/local/n8n/granize-whatsapp.json",
  ]) {
    try { return JSON.parse(await readFile(new URL(path, import.meta.url), "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  throw new Error("Exportação do fluxo do WhatsApp não encontrada.");
}
