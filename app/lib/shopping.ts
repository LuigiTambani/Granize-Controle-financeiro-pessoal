import { SHOPPING_HELP } from "./bot-messages.ts";
export { SHOPPING_HELP };

export type ShoppingItem = {
  id: string;
  name: string;
  completedAt: string | null;
  source: "manual" | "whatsapp";
  createdAt: string;
};

export type ShoppingCommand =
  | { action: "list" }
  | { action: "add" | "complete" | "remove"; items: string[] }
  | { action: "help"; message: string };

export function shoppingKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
}

export function shoppingNames(value: string): string[] {
  const names = value.split(/[,;\n]+|\s+e\s+/i).map((name) => name
    .replace(/^[\s:–—-]+|[\s.!?]+$/g, "")
    .replace(/^(?:o|a|os|as|um|uma|uns|umas)\s+/i, "")
    .replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!names.length || names.length > 30 || names.some((name) => name.length > 120 || Array.from(name).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))) {
    throw new Error("Informe de 1 a 30 produtos, com até 120 caracteres por item.");
  }
  return [...new Map(names.map((name) => [shoppingKey(name), name])).values()];
}

export function shoppingProductKey(value: string) {
  return shoppingKey(value).replace(/^(?:\d+(?:[.,]\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(?:(?:caixas?|pacotes?|litros?|quilos?|kg|unidades?|garrafas?|latas?|sacos?)\s+(?:de\s+)?)?/, "").replace(/\s+\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|litros?)$/, "");
}

export function parseShoppingCommand(input: string): ShoppingCommand | null {
  let text = input.trim().replace(/^(?:(?:oi|olá|ola|ei)[\s,]+)?(?:granize|grenais)\b[\s,!:.-]*/i, "");
  for (let pass = 0; pass < 3; pass++) text = text.replace(/^(?:(?:por favor|por gentileza|pronto)[\s,]+|(?:você|voce|vc)\s+(?:pode|poderia|consegue)\s+(?:me\s+)?|(?:pode|poderia|consegue)\s+(?:me\s+)?|(?:eu\s+)?(?:quero|gostaria de)\s+)/i, "");
  text = text.replace(/[.!?]+$/, "").replace(/[,\s]+(?:por favor|por gentileza|pra mim|para mim|obrigad[oa])$/i, "").replace(/\blista\s+(?:do mercado|de supermercado|de compra)\b/gi, "lista de compras").trim();
  text = text.replace(/^me\s+(?=(?:anot|adicion|coloc|inclu|tir|remov|marc))/i, "").replace(/^((?:anot|adicion|coloc|inclu|tir|remov|marc)\w*)\s+(?:pra mim|para mim)\s+/i, "$1 ");
  const normalized = shoppingKey(text);
  const hasList = /\blista(?: de compras)?\b/.test(normalized);
  const help = (message = "") => ({ action: "help" as const, message: message ? `${message}\n\n${SHOPPING_HELP}` : SHOPPING_HELP });
  if (/^(?:ajuda|como|o que posso|comandos).*(?:compras|lista)/.test(normalized)) return help();
  if (/\b(?:nao|nunca)\s+(?:adicione|adiciona|anote|anota|coloque|coloca|inclua|inclui|remova|remove|tire|tira|marque|marca|comprei|comprar)\b/.test(normalized)) return help("Não alterei a lista porque sua mensagem contém uma negação. Diga apenas o que você quer adicionar ou dar baixa.");
  if (/^(?:adicione|adiciona|anote|anota|coloque|coloca|inclua|inclui|remova|remove|tire|tira|marque|marca|comprei)\b/.test(normalized) && /\b(?:nao|exceto|menos)\b/.test(normalized)) return help("Há uma exceção ou negação na frase. Para não alterar um produto errado, diga só os produtos que deseja alterar. Nada foi alterado.");
  if (/^(?:(?:me\s+)?(?:mostr[ae]|mostrar|exib[ae]|exibir|envie|envia|enviar|mande|manda|mandar|traz|traga|passa|passe|passar|ver|veja|consultar|listar|lista|abre|abra|abrir|ler)\s+(?:pra mim\s+|para mim\s+)?(?:a\s+)?)?(?:minha\s+)?lista(?:\s+de\s+compras)?$/.test(normalized)
    || /^(?:(?:me\s+)?(?:mostra|mostre|mostrar|mande|manda|envia|envie|lembra|lembre|diz|diga)\s+)?(?:o que|oq|que|quais).*(?:falta|faltando|comprar|na (?:minha )?lista|da (?:minha )?lista|tem (?:na |para |pra )?(?:comprar|lista))/.test(normalized)
    || (hasList && /^(?:cade|onde (?:esta|ta)|qual (?:e|era))\b/.test(normalized))
    || /^(?:tem (?:algo|alguma coisa)|ainda falta algo).*(?:comprar|lista)/.test(normalized)
    || /^(?:compras|ver compras|mostrar compras|minhas compras)$/.test(normalized)) return { action: "list" };
  if (/^(?:como|ajuda|o que|oq|qual|quais)\b/.test(normalized) && hasList) return help();
  const hasMoney = /r\$|\b(?:reais?|centavos?|paguei|gastei|custou|custa)\b|\bpor\s+(?:r\$\s*)?\d|\d[.,]\d{2}\b|\bcomprei\s+\d+\s+(?:no|na|em|com|pelo|pela)\b/.test(normalized);
  if (hasMoney && !hasList) return null;
  if (hasMoney && hasList) return help("Essa mensagem parece misturar uma compra com um gasto. Envie separadamente: “Já comprei o leite” e “Gastei 20 reais no mercado”. Nada foi alterado.");
  if (/\b(?:e depois|depois|tambem|e)\s+(?:me\s+)?(?:mostra|mostre|mostrar|manda|mande|envia|envie|tira|remova|exclua|marque|marca)\b/.test(normalized)) return help("Entendi mais de uma ação. Envie uma de cada vez, por exemplo “Anota leite” e depois “Me mostra minha lista”. Nada foi alterado.");
  let action: "add" | "complete" | "remove" = "add";
  let match = text.match(/^(?:marque|marca|marcar|d[eê]\s+baixa\s+(?:em\s+)?|dar\s+baixa\s+(?:em\s+)?)\s*(.+?)\s+(?:como\s+)?comprad[oa]s?$/i);
  if (match) action = "complete";
  if (!match) {
    match = text.match(/^(?:d[aáêe]\s+baixa|dar\s+baixa)\s+(?:(?:no|na|em)\s+)?(.+)$/i) || text.match(/^(.+?)\s+(?:já\s+|ja\s+)?comprad[oa]s?$/i);
    if (match) action = "complete";
  }
  if (!match) {
    match = text.match(/^(?:(?:eu\s+)?(?:já\s+|ja\s+)?(?:comprei|compramos|peguei)|(?:já\s+|ja\s+)(?:temos|tenho))\s+(.+?)(?:\s+d[ae]\s+(?:minha\s+)?lista(?:\s+de\s+compras)?)?$/i);
    if (match) action = "complete";
  }
  if (!match) {
    match = text.match(/^(?:remova|remove|remover|tire|tira|tirar|retire|retira|exclua|exclui|excluir|apague|apaga)\s+(.+?)(?:\s+d[ae]\s+(?:minha\s+)?lista(?:\s+de\s+compras)?)?$/i);
    if (match) action = "remove";
  }
  if (!match) match = text.match(/^(?:adicione|adiciona|adicionar|inclua|inclui|incluir|coloque|coloca|colocar|bote|bota|ponha|p[oõ]e|anote|anota|anotar|acrescente|acrescenta)\s+(?:na\s+(?:minha\s+)?lista(?:\s+de\s+compras)?\s*[:,-]?\s*)?(.+?)(?:\s+(?:à|a|na|em|pra|para)\s+(?:a\s+)?(?:minha\s+)?lista(?:\s+de\s+compras)?)?$/i);
  if (!match) match = text.match(/^(?:acabou|acabaram|faltou|faltaram|falta|faltam|(?:está|esta|estão|estao|tá|ta)\s+faltando|(?:eu\s+)?preciso\s+(?:comprar|de)|precisamos\s+(?:comprar|de)|comprar)\s+(.+)$/i);
  if (!match) match = text.match(/^(?:(?:eu\s+)?(?:estou|t[oô]|estamos|ficamos)\s+sem|n[aã]o\s+(?:tem|temos|tenho|há|ha)(?:\s+mais)?)\s+(.+)$/i);
  if (!match) match = text.match(/^(?:lista(?:\s+de\s+compras)?|compras)\s*:\s*(.+)$/i);
  if (!match) {
    if (hasList || /^(?:adicione|adiciona|anote|anota|remova|tira|marque|comprar)\b/.test(normalized)) return help("Não identifiquei o produto. Inclua o nome na mensagem, como “Anota leite e arroz”.");
    return null;
  }
  const products = match[1].replace(/\s+(?:aqui\s+)?(?:em casa|aqui em casa)$/i, "").trim();
  if (/\b(?:dinheiro|saldo|salario|grana|credito|tempo)\b/.test(shoppingKey(products))) return null;
  if (/^(?:tudo|todos|todas|a lista|os itens|as compras|o que falta|compras|itens|produtos)$/i.test(products)) return help("Diga quais produtos você quer alterar. Não vou limpar nem modificar a lista inteira por uma frase genérica.");
  try { return { action, items: shoppingNames(products) }; }
  catch (error) { return help(error instanceof Error ? error.message : "Informe os produtos."); }
}

export function formatShoppingList(items: ShoppingItem[]) {
  const pending = items.filter((item) => !item.completedAt);
  if (!pending.length) return "🛒 *Sua lista está em dia!*\nNão há produtos pendentes.\n\nPara adicionar, diga “Anota leite e arroz” ou “Acabou a pasta de dente”.\nIsso cria um lembrete, não uma despesa.";
  return `🛒 *Sua lista de compras*\n${pending.length} ${pending.length === 1 ? "item pendente" : "itens pendentes"}\n\n${pending.slice(0, 50).map((item, index) => `${index + 1}. ${item.name}`).join("\n")}${pending.length > 50 ? `\n\nMais ${pending.length - 50} itens disponíveis no site.` : ""}\n\nDepois de comprar, diga “Já comprei ${pending[0].name}”. Para tirar um item, diga “Tira ${pending[0].name} da lista”.\n\nDar baixa na lista não registra uma despesa. Para registrar o gasto, envie o valor separadamente.`;
}
