import { BOT_GUIDE, CATEGORY_HELP, SHOPPING_HELP } from "./bot-messages.ts";

export type FinancialType = "income" | "expense";
export type MessageInput = { text: string; inputType?: string; instanceName?: string; phone?: string; externalId?: string; transcriptionError?: string };
export type FinancialCommand = MessageInput & {
  understoodText: string; action: "transaction" | "summary" | "help";
  type?: FinancialType; category?: string; amount?: number; description?: string;
  transactionDate?: string; transactionTime?: string; confirmation?: string; responseText?: string;
};

const fold = (value: string) => value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function cleanCategory(value: unknown) {
  return typeof value === "string" ? value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
}
const words: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, dezanove: 19, vinte: 20,
  trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200,
  trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600,
  setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800,
  novecentos: 900, novecentas: 900, meio: 0.5, meia: 0.5,
};
const numberWord = Object.keys(words).concat(["milhoes", "milhao", "mil"]).sort((a, b) => b.length - a.length).join("|");
function spokenNumber(value: string) {
  let total = 0, part = 0;
  for (const token of value.split(/\s+/)) {
    if (token === "e") continue;
    if (token === "mil") { total += (part || 1) * 1000; part = 0; }
    else if (token === "milhao" || token === "milhoes") { total = (total + part || 1) * 1000000; part = 0; }
    else part += words[token] ?? 0;
  }
  return total + part;
}
type Amount = { start: number; end: number; value: number; raw: string; cents: boolean };
function amountsIn(text: string): Amount[] {
  const found: Amount[] = [];
  const numeric = /\b\d+(?:(?:\.\d{3})+(?:,\d{1,2})?|[.,]\d{1,2})?(?:\s*(?:milhoes|milhao|mil|k)\b)?/g;
  for (const match of text.matchAll(numeric)) {
    const raw = match[0];
    const multiplier = /milhao|milhoes/.test(raw) ? 1000000 : /mil|k/.test(raw) ? 1000 : 1;
    const number = raw.replace(/\s*(milhoes|milhao|mil|k)$/, "");
    const value = Number(number.includes(",") ? number.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(?:\.\d{3})+$/.test(number) ? number.replace(/\./g, "") : number) * multiplier;
    found.push({ start: match.index!, end: match.index! + raw.length, value, raw, cents: false });
  }
  const spoken = new RegExp(`\\b(?:${numberWord})(?:\\s+(?:e\\s+)?(?:${numberWord}))*\\b`, "g");
  for (const match of text.matchAll(spoken)) {
    let start = match.index!, raw = match[0];
    const end = start + raw.length;
    const overlap = found.find(item => start < item.end && end > item.start);
    if (overlap) {
      if (end <= overlap.end) continue;
      raw = text.slice(overlap.end, end).replace(/^\s*(?:e\s+)?/, "");
      start = end - raw.length;
      if (!raw) continue;
    }
    if (/^(um|uma|meia)$/.test(raw) && !/^\s*(?:real|reais|conto|centavo)/.test(text.slice(end))) continue;
    found.push({ start, end, value: spokenNumber(raw), raw, cents: false });
  }
  found.sort((a, b) => a.start - b.start);
  for (const item of found) item.cents = /^\s*centavos?\b/.test(text.slice(item.end));
  const merged: Amount[] = [];
  for (const item of found) {
    const previous = merged.at(-1);
    if (previous && item.cents && item.value < 100 && /^\s*(?:reais?|contos?)?\s*e?\s*$/.test(text.slice(previous.end, item.start))) {
      previous.value += item.value / 100; previous.end = item.end; continue;
    }
    if (previous && /\b(mil|k)$/.test(previous.raw) && /^[\s,e]+$/.test(text.slice(previous.end, item.start)) && item.value < 1000 && !item.cents) {
      previous.value += item.value; previous.end = item.end; continue;
    }
    merged.push({ ...item, value: item.cents ? item.value / 100 : item.value });
  }
  return merged;
}

const income = /\b(?:ganhei|ganhamos|ganhar|ganhado|recebi|recebemos|receber|recebido|entrou|caiu|depositaram|creditaram|me pagaram|vendi|lucrei|faturei|pix recebido)\b/;
const incomeContext = /\b(?:salario|renda|reembolso|estorno|comissao|bonus|premio|dividendos?)\b/;
const expense = /\b(?:gastei|gastamos|gastar|gastado|paguei|pagamos|pagar|comprei|compramos|comprar|saiu|debitaram|debitou|descontaram|despesa|boleto|pix enviado|transferi|enviei|mandei|custou|fiz (?:um )?pix)\b/;
const expenseContext = /\b(?:uber|taxi|onibus|mercado|supermercado|restaurante|ifood|padaria|farmacia|aluguel|condominio|gasolina|combustivel|cinema|netflix|spotify)\b/;

const namedCategories: [RegExp, string][] = [
  [/\bsalarios?\b/g, "Salário"], [/\balimentacao\b/g, "Alimentação"],
  [/\btransporte\b/g, "Transporte"], [/\bsaude\b/g, "Saúde"],
  [/\beducacao\b/g, "Educação"], [/\bmoradia\b/g, "Moradia"],
  [/\blazer\b/g, "Lazer"], [/\bassinaturas?\b/g, "Assinaturas"],
  [/\binvestimentos?\b/g, "Investimentos"], [/\bimpostos?\b/g, "Impostos"],
  [/\b(?:doacao|doacoes)\b/g, "Doações"], [/\bcomiss(?:ao|oes)\b/g, "Comissão"],
  [/\bbonus\b/g, "Bônus"], [/\breembolsos?\b/g, "Reembolso"],
  [/\bdividendos?\b/g, "Dividendos"], [/\baposentadoria\b/g, "Aposentadoria"],
  [/\bpensao\b/g, "Pensão"], [/\bfreelance\b/g, "Freelance"],
  [/\baluguel\b/g, "Aluguel"], [/\bcombustivel\b/g, "Combustível"],
];

function categoryNamedIn(text: string, type: FinancialType) {
  const matches = new Set<string>();
  for (const [pattern, category] of namedCategories) {
    for (const match of text.matchAll(pattern)) {
      const before = text.slice(Math.max(0, match.index! - 45), match.index);
      // "Usei meu salário" identifies the source of funds, not the expense category.
      if (type === "expense" && category === "Salário" && /\b(?:do dinheiro do\s+|(?:do|com|usando|usei|gastei|paguei)\s+(?:o\s+)?meu\s+)$/.test(before)) continue;
      if (/\b(?:sem|nao(?: e| foi)?|exceto|tirando)\s+(?:(?:o|a|meu|minha)\s+)?$/.test(before)) continue;
      matches.add(category);
    }
  }
  return [...matches];
}

function categoryFromContext(text: string, type: FinancialType) {
  const rules: [RegExp, string][] = type === "expense" ? [
    [/\b(?:supermercado|mercado|restaurante|ifood|padaria|lanchonete|lanche|almoco|jantar|pizza|hamburguer|cafe da manha|acougue|hortifruti|leite|arroz|feijao|alimentos?)\b/g, "Alimentação"],
    [/\b(?:uber|taxi|onibus|metro|passagem|estacionamento|pedagio|corrida de aplicativo)\b/g, "Transporte"],
    [/\b(?:farmacia|remedios?|medicamentos?|consulta medica|medico|dentista|exame|hospital|plano de saude)\b/g, "Saúde"],
    [/\b(?:faculdade|escola|curso|mensalidade escolar|material escolar|livros?|universidade)\b/g, "Educação"],
    [/\b(?:condominio|conta de (?:agua|luz|energia|gas|internet)|energia eletrica|internet residencial|reparo da casa)\b/g, "Moradia"],
    [/\b(?:netflix|spotify|prime video|disney|hbo|max streaming|streaming)\b/g, "Assinaturas"],
    [/\b(?:cinema|teatro|show|ingresso|parque|videogame)\b/g, "Lazer"],
    [/\b(?:roupas?|camisa|camiseta|calca|vestido|tenis|sapatos?|calcados?)\b/g, "Vestuário"],
    [/\b(?:barbeiro|barbearia|cabeleireiro|salao de beleza|manicure|corte de cabelo)\b/g, "Cuidados pessoais"],
    [/\b(?:veterinario|pet\s?shop|racao|banho do cachorro)\b/g, "Pets"],
    [/\b(?:gasolina|diesel|etanol|abasteci|posto de combustivel)\b/g, "Combustível"],
  ] : [
    [/\b(?:freela|cliente|servico prestado|trabalho extra|projeto entregue)\b/g, "Trabalho"],
    [/\b(?:presente|doacao)\b/g, "Presentes e doações"],
    [/\b(?:venda|vendi)\b/g, "Vendas"],
    [/\b(?:rendimento|juros recebidos)\b/g, "Rendimentos"],
  ];
  const categories = new Set<string>();
  for (const [pattern, category] of rules) for (const match of text.matchAll(pattern)) {
    const before = text.slice(Math.max(0, match.index! - 25), match.index);
    if (!/\b(?:sem|nao (?:foi |e )?(?:no |na |com )?|exceto|tirando)\s*$/.test(before)) categories.add(category);
  }
  return categories.size === 1 ? [...categories][0] : "";
}

export function interpretFinancialMessage(input: MessageInput, now = new Date()): FinancialCommand {
  const text = String(input.text || "").trim().slice(0, 4000);
  let normalized = fold(text);
  const base: FinancialCommand = { ...input, text, understoodText: text, action: "help" };
  const audioIntro = input.inputType === "audio" && text ? `🎙️ Entendi: _${text}_\n\n` : "";
  const help = (message: string): FinancialCommand => ({ ...base, action: "help", responseText: `${audioIntro}${message}` });
  if (input.transcriptionError) return help(input.transcriptionError);
  if (!text) return help("Não consegui entender. Envie um texto ou grave o áudio novamente.");
  const conversational = normalized.replace(/^\s*(?:(?:oi|ola|ei)[\s,]+)?(?:granize|grenais)\b[\s,!:.-]*/, "").replace(/[.!?]+$/, "").trim();
  if (/^(?:oi|ola|bom dia|boa tarde|boa noite|ajuda|menu|comandos|como funciona|o que voce faz|como (?:te |posso )?usar|comecar)$/.test(conversational)) return help(BOT_GUIDE);
  if (/^(?:ajuda|como|quais|o que).*(?:categorias?|categorizar|classificar)/.test(conversational)) return help(CATEGORY_HELP);
  if (/^(?:ajuda|como).*(?:compras|lista)/.test(conversational)) return help(SHOPPING_HELP);
  if (/^(?:obrigad[oa]|valeu|muito obrigad[oa]|perfeito|ok|certo)$/.test(conversational)) return help("Por nada! 😊 Quando precisar, envie seu gasto, receita ou pedido para a lista de compras. Para ver exemplos, diga *ajuda*.");

  // Categories may be named naturally ("de salário") or with "categoria".
  // An explicit category overrides context; uncertain context remains uncategorized.
  const removals: { start: number; end: number }[] = [];
  for (const match of normalized.matchAll(/^\s*(?:(?:oi|ola|ei)[\s,]+)?(?:granize|grenais)\b[\s,;:!.-]*/g)) removals.push({ start: match.index!, end: match.index! + match[0].length });
  const categoryMatch = /\b(?:na\s+)?categoria\s*(?::|de\b)?\s*([^,;.!?\n]{1,60}?)(?=\s+(?:hoje|ontem|anteontem|as\s+\d|dia\s+\d|gastei|paguei|recebi|ganhei|comprei|entrou|caiu)\b|[,;.!?\n]|$)/i.exec(normalized);
  let category = "";
  const uncategorizedMatch = /\b(?:sem categoria|nao categorizar|nao classificar)\b/.exec(normalized);
  if (uncategorizedMatch) {
    removals.push({ start: uncategorizedMatch.index, end: uncategorizedMatch.index + uncategorizedMatch[0].length });
    normalized = normalized.replace(uncategorizedMatch[0], " ".repeat(uncategorizedMatch[0].length));
  } else if (categoryMatch) {
    const start = categoryMatch.index + categoryMatch[0].indexOf(categoryMatch[1]);
    category = cleanCategory(text.slice(start, start + categoryMatch[1].length));
    category = category.charAt(0).toLocaleUpperCase("pt-BR") + category.slice(1);
    normalized = normalized.slice(0, categoryMatch.index) + " ".repeat(categoryMatch[0].length) + normalized.slice(categoryMatch.index + categoryMatch[0].length);
    removals.push({ start: categoryMatch.index, end: categoryMatch.index + categoryMatch[0].length });
  }

  const isExpense = expense.test(normalized);
  const isIncome = income.test(normalized) || (!isExpense && incomeContext.test(normalized));
  if ((/\b(?:saldo|resumo|extrato|relatorio|quanto tenho|como estao minhas financas)\b/.test(normalized) && !isIncome && !isExpense) || /^\s*(?:quanto|qual o total).*\b(?:gastei|recebi|ganhei|paguei|despesas|receitas)\b/.test(normalized)) return { ...base, action: "summary" };
  if (/\b(?:nao|nunca)\s+(?:(?:eu|mais|cheguei a)\s+)?(?:gastei|paguei|recebi|ganhei|comprei)\b/.test(normalized) || /\b(?:vou|irei|pretendo|preciso|quero|tenho que|devo|gastarei|receberei)\b/.test(normalized)) return help("Não registrei: isso parece uma negação ou um gasto/ganho futuro. Diga um lançamento que já aconteceu, como *paguei 50 reais hoje*.");
  if (/\b(?:desconto|limite|emprestar|emprestado)\b/.test(normalized)) return help("Não registrei porque esse valor pode não ser uma movimentação efetiva. Diga se o dinheiro entrou ou saiu e qual foi o valor.");
  if (isIncome && isExpense) return help("Encontrei referências a entrada e saída na mesma mensagem. Envie um lançamento por vez, dizendo se você recebeu ou pagou.");

  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  let transactionDate = localDate;
  let transactionTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  if (/\b(?:anteontem|ontem)\b/.test(normalized)) {
    const date = new Date(`${localDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (/\banteontem\b/.test(normalized) ? 2 : 1));
    transactionDate = date.toISOString().slice(0, 10);
  }
  const explicitDate = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(normalized);
  if (explicitDate) {
    const year = explicitDate[3] || localDate.slice(0, 4);
    const date = `${year}-${explicitDate[2].padStart(2, "0")}-${explicitDate[1].padStart(2, "0")}`;
    const parsed = new Date(`${date}T12:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return help("Essa data não é válida. Informe a data no formato dia/mês/ano.");
    transactionDate = date;
    removals.push({ start: explicitDate.index, end: explicitDate.index + explicitDate[0].length });
    normalized = normalized.replace(explicitDate[0], " ".repeat(explicitDate[0].length));
  }
  const explicitTime = /\b(?:as\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?\b)/.exec(normalized);
  if (explicitTime) {
    const hour = Number(explicitTime[1]), minute = Number(explicitTime[2] || explicitTime[3] || 0);
    if (hour > 23 || minute > 59) return help("Esse horário não é válido. Use, por exemplo, *às 14:30*.");
    transactionTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    removals.push({ start: explicitTime.index, end: explicitTime.index + explicitTime[0].length });
    normalized = normalized.replace(explicitTime[0], " ".repeat(explicitTime[0].length));
  }
  const values = amountsIn(normalized);
  if (values.length !== 1) return help(values.length > 1 ? "Encontrei mais de um valor e não registrei nada. Envie um lançamento por mensagem, por exemplo: “Gastei 35,90 no mercado”." : isIncome || isExpense || expenseContext.test(normalized) ? "Faltou o valor; ainda não registrei nada. Diga, por exemplo: “Gastei 35,90 no mercado” ou “Recebi 100 reais”. Se você só comprou um produto da lista, diga “Já comprei o leite”." : `Ainda não ficou claro o que você quer fazer. Nada foi registrado.\n\n${BOT_GUIDE}`);
  const value = values[0];
  if (!Number.isFinite(value.value) || value.value <= 0 || value.value > 100000000 || /-\s*$/.test(normalized.slice(0, value.start))) return help("Informe um valor positivo e válido para o lançamento.");
  const type: FinancialType | null = isIncome ? "income" : isExpense || expenseContext.test(normalized) ? "expense" : null;
  if (!type) return help("Esse valor foi uma entrada ou uma saída? Diga, por exemplo, *recebi 100 reais* ou *paguei 100 reais*.");
  let naturalCategory = "";
  let inferredCategory = "";
  if (!category && !uncategorizedMatch) {
    const mentioned = categoryNamedIn(normalized, type);
    if (mentioned.length > 1) return help("Você mencionou mais de uma categoria. Diga qual delas usar, por exemplo: *categoria alimentação*. Nada foi registrado.");
    naturalCategory = mentioned[0] || "";
    category = naturalCategory;
    if (!category) category = inferredCategory = categoryFromContext(normalized, type);
  }
  const amount = Math.round(value.value * 100) / 100;
  removals.push({ start: value.start, end: value.end });
  let description = text;
  for (const range of removals.sort((a, b) => b.start - a.start)) description = description.slice(0, range.start) + " " + description.slice(range.end);
  description = description.replace(/\b(?:eu|acabei|agora|aqui|hoje|ontem|anteontem|ganhei|ganhar|recebi|receber|gastei|gastar|paguei|pagar|comprei|entrou|caiu|vendi|reais?|contos?|centavos?|no|na|em|de|do|da|por|um|uma|dia|às)\b/gi, " ").replace(/r\$/gi, " ").replace(/^[\s,.;:!-]+|[\s,.;:!-]+$/g, "").replace(/\s+/g, " ").trim();
  if (naturalCategory) description = naturalCategory;
  if (description.length < 2) description = type === "income" ? "Receita pelo WhatsApp" : "Despesa pelo WhatsApp";
  description = description.charAt(0).toLocaleUpperCase("pt-BR") + description.slice(1);
  description = description.slice(0, 120);
  const formatted = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
  const confirmation = `${audioIntro}✅ *${type === "income" ? "Receita" : "Despesa"} registrada*\n\n💰 ${formatted}\n📝 ${description}\n🏷️ Categoria: ${category || "Sem categoria"}${inferredCategory ? " (pelo contexto)" : ""}\n📅 ${transactionDate.split("-").reverse().join("/")} às ${transactionTime}\n\n${inferredCategory ? "Se preferir outra categoria nos próximos registros, acrescente “categoria Casa” à frase.\n" : ""}Confira e edite este lançamento pelo site. Para ver o resumo em PDF, diga “Meu resumo”.`;
  return { ...base, action: "transaction", type, category, description, amount, transactionDate, transactionTime, confirmation };
}
