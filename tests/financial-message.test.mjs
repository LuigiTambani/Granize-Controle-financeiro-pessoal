import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretFinancialMessage } from '../app/lib/financial-message.ts';

const now = new Date('2026-11-29T01:10:00Z');
const cases = [
  ['Acabei de ganhar 10 reais da minha mãe.', 'income', 10],
  ['Ganhei dez reais', 'income', 10],
  ['acabei de ganhar 5 mil reais', 'income', 5000],
  ['acabei de ganhar 100 reais', 'income', 100],
  ['Ganhei cinco mil reais', 'income', 5000],
  ['Recebi dois mil e quinhentos reais de salário', 'income', 2500, 'Salário'],
  ['Recebi mil e duzentos reais', 'income', 1200],
  ['Recebi 2,5 mil de salário', 'income', 2500, 'Salário'],
  ['Entrou 5k na conta', 'income', 5000],
  ['Recebi R$ 5.000,75 do cliente', 'income', 5000.75, 'Trabalho'],
  ['Me pagaram 300 pelo serviço', 'income', 300],
  ['Caiu 250 de comissão', 'income', 250, 'Comissão'],
  ['Vendi uma bicicleta por 800 reais', 'income', 800, 'Vendas'],
  ['Salário 3.200,50', 'income', 3200.50, 'Salário'],
  ['Recebi cem reais', 'income', 100],
  ['Recebi meu pagamento de 5000 reais', 'income', 5000],
  ['Ganhei 5 mil e cinquenta reais', 'income', 5050],
  ['Paguei 35,90 no mercado', 'expense', 35.90, 'Alimentação'],
  ['Gastei R$ 1.234,56 no supermercado', 'expense', 1234.56, 'Alimentação'],
  ['Gastei 45.90 no restaurante', 'expense', 45.90, 'Alimentação'],
  ['Paguei cinquenta reais e vinte e cinco centavos', 'expense', 50.25],
  ['Paguei 50 reais e 50 centavos', 'expense', 50.50],
  ['Gastei cinquenta centavos', 'expense', 0.50],
  ['Uber 23,90', 'expense', 23.90, 'Transporte'],
  ['Comprei um lanche por 18 reais', 'expense', 18, 'Alimentação'],
  ['Fiz um pix de 80 reais para meu irmão', 'expense', 80],
  ['Paguei 99 reais de táxi', 'expense', 99, 'Transporte'],
  ['Paguei 1500 no aluguel ontem', 'expense', 1500, 'Aluguel'],
  ['Granize, acabei de ganhar 2599 reais de salário', 'income', 2599, 'Salário'],
  ['Granize, recebi dois mil quinhentos e noventa e nove reais de salário', 'income', 2599, 'Salário'],
  ['Granize, ganhei dois mil e quinhentos e noventa e nove reais do meu salário', 'income', 2599, 'Salário'],
  ['Granize, recebi R$ 2.599,99 de salário', 'income', 2599.99, 'Salário'],
];

test('falha de transcrição não mostra uma confirmação de entendimento vazia', () => {
  const result = interpretFinancialMessage({ text: '', inputType: 'audio', transcriptionError: 'Não consegui transcrever esse áudio. Nada foi registrado.' }, now);
  assert.equal(result.action, 'help');
  assert.doesNotMatch(result.responseText, /Entendi|__/);
});
for (const [text, type, amount, category = ''] of cases) {
  test(`interpreta texto e transcrição: ${text}`, () => {
    for (const inputType of ['text', 'audio']) {
      const result = interpretFinancialMessage({ text, inputType }, now);
      assert.equal(result.action, 'transaction', JSON.stringify(result));
      assert.equal(result.type, type);
      assert.equal(result.amount, amount);
      assert.equal(result.category, category, 'só deve coletar a categoria mencionada, sem inferir pelo estabelecimento');
      assert.ok(result.confirmation.includes(category || 'Sem categoria'));
      assert.equal(result.confirmation.includes('🎙️'), inputType === 'audio');
    }
  });
}

test('salário na frase basta como categoria e o título não contém vocativo nem preenchimento', () => {
  for (const text of ['Granize, eu acabei de ganhar R$ 2.500 do meu salário.', 'Oi Granize, acabei de receber 2599 reais de salário', 'Granize, recebi salário de 2599 reais']) {
    const result = interpretFinancialMessage({ text, inputType: 'audio' }, now);
    assert.equal(result.action, 'transaction');
    assert.equal(result.category, 'Salário');
    assert.equal(result.description, 'Salário');
    assert.doesNotMatch(result.description, /Granize|meu|acabei/i);
  }
});

test('coleta categorias nomeadas naturalmente sem exigir a palavra categoria', () => {
  for (const [text, category] of [
    ['gastei 30 com alimentação', 'Alimentação'], ['paguei 80 de transporte', 'Transporte'],
    ['gastei 120 com saúde', 'Saúde'], ['paguei 200 em educação', 'Educação'],
    ['recebi 350 de reembolso', 'Reembolso'], ['recebi 800 de freelance', 'Freelance'],
    ['paguei 2000 de salário', 'Salário'],
  ]) {
    const result = interpretFinancialMessage({ text }, now);
    assert.equal(result.action, 'transaction', text);
    assert.equal(result.category, category, text);
    assert.equal(result.description, category, text);
  }
});

test('não usa uma origem de fundos ou uma categoria negada como categoria do gasto', () => {
  for (const text of ['gastei 50 do meu salário no mercado', 'paguei 50 com meu salário no mercado', 'paguei 50 a João, não é alimentação']) {
    const result = interpretFinancialMessage({ text }, now);
    assert.equal(result.action, 'transaction', text);
    assert.equal(result.type, 'expense');
    assert.equal(result.category, text.includes('mercado') ? 'Alimentação' : '', text);
  }
});

test('categoria explícita prevalece e múltiplas categorias naturais pedem esclarecimento', () => {
  assert.equal(interpretFinancialMessage({ text: 'ganhei 2599 de salário, categoria Trabalho' }, now).category, 'Trabalho');
  assert.equal(interpretFinancialMessage({ text: 'gastei 50 com alimentação e transporte' }, now).action, 'help');
});

test('contexto claro categoriza e remove apenas o chamamento do bot', () => {
  const result = interpretFinancialMessage({ text: 'Granize, gastei 45 no mercado' }, now);
  assert.equal(result.category, 'Alimentação');
  assert.equal(result.description, 'Mercado');
  const empty = interpretFinancialMessage({ text: 'Granize, ganhei 10 reais aqui' }, now);
  assert.equal(empty.description, 'Receita pelo WhatsApp');
  assert.equal(empty.category, '');
});
test('só preenche categoria explicitamente informada', () => {
  assert.equal(interpretFinancialMessage({ text: 'Gastei 50 no mercado, categoria alimentação' }, now).category, 'Alimentação');
  assert.equal(interpretFinancialMessage({ text: 'Recebi 5000 de salário, na categoria trabalho' }, now).category, 'Trabalho');
  assert.equal(interpretFinancialMessage({ text: 'Categoria transporte, paguei 35 no Uber' }, now).category, 'Transporte');
  const yesterday = interpretFinancialMessage({ text: 'paguei 35 no Uber categoria transporte ontem' }, now);
  assert.equal(yesterday.category, 'Transporte');
  assert.equal(yesterday.transactionDate, '2026-11-27');
  assert.equal(yesterday.description, 'Uber');
});
test('data e horário respeitam São Paulo e não viram valores monetários', () => {
  const today = interpretFinancialMessage({ text: 'paguei 80 reais' }, now);
  assert.equal(today.transactionDate, '2026-11-28');
  assert.equal(today.transactionTime, '22:10');
  assert.equal(interpretFinancialMessage({ text: 'paguei 80 ontem' }, now).transactionDate, '2026-11-27');
  assert.equal(interpretFinancialMessage({ text: 'paguei 80 anteontem' }, now).transactionDate, '2026-11-26');
  const explicit = interpretFinancialMessage({ text: 'paguei 80 no dia 20/11/2026 às 14:30' }, now);
  assert.equal(explicit.amount, 80);
  assert.equal(explicit.transactionDate, '2026-11-20');
  assert.equal(explicit.transactionTime, '14:30');
});
for (const text of ['vou gastar 100 amanhã', 'não gastei 100', 'preciso pagar 80', 'ganhei um desconto de 50', 'recebi 100 e gastei 50', 'paguei 20 no almoço e 30 no mercado', 'paguei -50', 'paguei 0 reais', 'paguei 100 em 31/02/2026', 'paguei 100 às 25:90', 'cem reais', 'ganhei um presente']) {
  test(`não registra mensagem ambígua ou inválida: ${text}`, () => assert.equal(interpretFinancialMessage({ text }, now).action, 'help'));
}
test('comando de resumo não captura um lançamento com a palavra saldo', () => {
  assert.equal(interpretFinancialMessage({ text: 'qual meu saldo?' }, now).action, 'summary');
  assert.equal(interpretFinancialMessage({ text: 'gastei 100 do meu saldo' }, now).action, 'transaction');
  assert.equal(interpretFinancialMessage({ text: 'quanto gastei esse mês?' }, now).action, 'summary');
  assert.equal(interpretFinancialMessage({ text: 'me envie o relatório' }, now).action, 'summary');
});

for (const [text, category] of [
  ['paguei 50 na farmácia','Saúde'], ['gastei 400 no curso','Educação'],
  ['paguei 30 na Netflix','Assinaturas'], ['gastei 25 no cinema','Lazer'],
  ['comprei uma camiseta por 80 reais','Vestuário'], ['paguei 45 no barbeiro','Cuidados pessoais'],
  ['gastei 90 na ração','Pets'], ['paguei 200 de gasolina','Combustível'],
  ['paguei 150 na conta de luz','Moradia'], ['recebi 300 de freela','Trabalho'],
  ['ganhei 100 de presente','Presentes e doações'],
]) test(`categoria contextual: ${text}`, () => {
  const result=interpretFinancialMessage({text},now);
  assert.equal(result.action,'transaction'); assert.equal(result.category,category);
  assert.match(result.confirmation,/pelo contexto/);
});

test('categoria escolhida e sem categoria prevalecem sobre a classificação contextual', () => {
  assert.equal(interpretFinancialMessage({text:'paguei 50 no mercado, categoria Casa'},now).category,'Casa');
  assert.equal(interpretFinancialMessage({text:'paguei 50 no mercado, sem categoria'},now).category,'');
  assert.equal(interpretFinancialMessage({text:'recebi 2500 de salário sem categoria'},now).category,'');
  assert.equal(interpretFinancialMessage({text:'paguei 50 no mercado, não categorizar'},now).category,'');
  assert.equal(interpretFinancialMessage({text:'paguei 50 a João'},now).category,'');
  assert.equal(interpretFinancialMessage({text:'paguei 50 entre mercado e Uber'},now).category,'');
});

for(const text of ['oi','Granize, ajuda','bom dia','menu','como funciona']) test(`orientação sem lançamento: ${text}`,()=>{
  const result=interpretFinancialMessage({text},now);
  assert.equal(result.action,'help'); assert.match(result.responseText,/Lista de compras/); assert.match(result.responseText,/PDF/);
});

test('ajuda direcionada explica categorias sem pedir valor ou registrar nada',()=>{
  const result=interpretFinancialMessage({text:'ajuda com categorias'},now);
  assert.equal(result.action,'help');assert.match(result.responseText,/Como funcionam as categorias/);assert.doesNotMatch(result.responseText,/Qual foi o valor/);
});
