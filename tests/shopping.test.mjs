import assert from "node:assert/strict";
import test from "node:test";
import { formatShoppingList, parseShoppingCommand, shoppingKey, shoppingNames } from "../app/lib/shopping.ts";

test("interpreta o exemplo da Rafaella e variações de produtos em falta", () => {
  for (const text of ["Granize, acabou a pasta de dente.", "Acabou a pasta de dente", "Está faltando a pasta de dente", "Preciso comprar pasta de dente"]) {
    assert.deepEqual(parseShoppingCommand(text), { action: "add", items: ["pasta de dente"] });
  }
  assert.deepEqual(parseShoppingCommand("Adicione 2 caixas de leite, arroz e café à lista de compras"), { action: "add", items: ["2 caixas de leite", "arroz", "café"] });
  assert.deepEqual(parseShoppingCommand("Coloque o leite na minha lista"), { action: "add", items: ["leite"] });
});

test("consulta, marca e remove somente com intenção explícita de lista", () => {
  for (const text of ["Lista de compras", "Minha lista", "O que preciso comprar?", "Me mostre a lista de compras"]) assert.equal(parseShoppingCommand(text)?.action, "list");
  assert.deepEqual(parseShoppingCommand("Marque leite como comprado"), { action: "complete", items: ["leite"] });
  assert.deepEqual(parseShoppingCommand("Já comprei o leite da lista"), { action: "complete", items: ["leite"] });
  assert.deepEqual(parseShoppingCommand("Remova o arroz da minha lista de compras"), { action: "remove", items: ["arroz"] });
  for (const text of ["Gastei 58 no restaurante", "Comprei leite por 20 reais", "Recebi 2500 de salário", "Acabei de ganhar 5 mil reais", "Saldo", "Resumo", "oi"]) assert.equal(parseShoppingCommand(text), null, text);
});

test("normaliza duplicados e valida produtos sem descartar texto silenciosamente", () => {
  assert.equal(shoppingKey("  CAFÉ  "), "cafe");
  assert.deepEqual(shoppingNames("Café, café, CAFÉ; leite e arroz"), ["CAFÉ", "leite", "arroz"]);
  for (const value of ["  ", "x".repeat(121), Array.from({ length: 31 }, (_, i) => `item ${i}`).join(",")]) assert.throws(() => shoppingNames(value));
  assert.equal(parseShoppingCommand(`Acabou ${"x".repeat(121)}`)?.action, "help");
});

test("lista enviada no WhatsApp mostra apenas pendentes e informa quando está vazia", () => {
  const items = [{ id: "1", name: "pasta de dente", completedAt: null, source: "whatsapp" }, { id: "2", name: "leite", completedAt: "2026-11-11", source: "manual" }];
  const text = formatShoppingList(items);
  assert.match(text, /1 item pendente/);
  assert.match(text, /1\. pasta de dente/);
  assert.doesNotMatch(text, /2\. leite/);
  assert.match(formatShoppingList([]), /em dia/);
});

for (const text of ['anota leite e arroz', 'Oi Granize, pode anotar leite e arroz pra mim?', 'Granize, você consegue colocar leite e arroz na minha lista?', 'Por favor, pode me adicionar leite e arroz na lista de compras?', 'preciso de leite e arroz', 'quero comprar leite e arroz', 'faltam leite e arroz', 'compras: leite e arroz', 'inclua na lista leite e arroz','Grenais, anota leite e arroz na minha lista de compras por favor.','me anota leite e arroz','adiciona pra mim leite e arroz']) {
  test(`pedido natural de adição: ${text}`, () => assert.deepEqual(parseShoppingCommand(text), {action:'add',items:['leite','arroz']}));
}

for (const text of ['Me passa minha lista', 'Me mostra o que falta comprar', 'Poderia mandar minha lista?', 'O que eu tenho que comprar?', 'Quais itens estão na minha lista?', 'Me lembra o que falta comprar', 'Mostra a lista do mercado', 'Quero ver minha lista, por favor', 'Compras']) {
  test(`consulta natural: ${text}`, () => assert.deepEqual(parseShoppingCommand(text), {action:'list'}));
}

for (const text of ['Já comprei o leite', 'Eu já comprei o leite', 'pronto, comprei leite', 'leite comprado', 'dá baixa no leite', 'marque leite como comprado', 'marca leite como comprado']) {
  test(`baixa natural: ${text}`, () => assert.deepEqual(parseShoppingCommand(text), {action:'complete',items:['leite']}));
}

for (const text of ['tira leite da lista', 'remova leite', 'exclua o leite da minha lista de compras']) {
  test(`remoção natural: ${text}`, () => assert.deepEqual(parseShoppingCommand(text), {action:'remove',items:['leite']}));
}

for (const text of ['não adicione leite', 'não comprei leite', 'adicione tudo na lista', 'remova todos da lista', 'anote leite e depois me mostra a lista', 'adicione leite e arroz e me mostre a lista', 'como adiciono produtos na lista?', 'comprei leite por 20 reais da lista']) {
  test(`ambiguidade ou pedido de ajuda não altera produtos: ${text}`, () => assert.equal(parseShoppingCommand(text)?.action,'help'));
}

for (const text of ['comprei arroz por 20 reais', 'Comprei 80 no supermercado', 'paguei 50 no mercado', 'faltou dinheiro', 'acabou meu salário', 'não gastei 100', 'recebi 50 da minha mãe']) {
  test(`lista não captura lançamento financeiro: ${text}`, () => assert.equal(parseShoppingCommand(text),null));
}
