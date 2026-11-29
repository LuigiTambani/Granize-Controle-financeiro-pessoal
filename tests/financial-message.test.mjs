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
  ['Recebi dois mil e quinhentos reais de salário', 'income', 2500],
  ['Recebi mil e duzentos reais', 'income', 1200],
  ['Recebi 2,5 mil de salário', 'income', 2500],
  ['Entrou 5k na conta', 'income', 5000],
  ['Recebi R$ 5.000,75 do cliente', 'income', 5000.75],
  ['Me pagaram 300 pelo serviço', 'income', 300],
  ['Caiu 250 de comissão', 'income', 250],
  ['Vendi uma bicicleta por 800 reais', 'income', 800],
  ['Salário 3.200,50', 'income', 3200.50],
  ['Recebi cem reais', 'income', 100],
  ['Recebi meu pagamento de 5000 reais', 'income', 5000],
  ['Ganhei 5 mil e cinquenta reais', 'income', 5050],
  ['Paguei 35,90 no mercado', 'expense', 35.90],
  ['Gastei R$ 1.234,56 no supermercado', 'expense', 1234.56],
  ['Gastei 45.90 no restaurante', 'expense', 45.90],
  ['Paguei cinquenta reais e vinte e cinco centavos', 'expense', 50.25],
  ['Paguei 50 reais e 50 centavos', 'expense', 50.50],
  ['Gastei cinquenta centavos', 'expense', 0.50],
  ['Uber 23,90', 'expense', 23.90],
  ['Comprei um lanche por 18 reais', 'expense', 18],
  ['Fiz um pix de 80 reais para meu irmão', 'expense', 80],
  ['Paguei 99 reais de táxi', 'expense', 99],
  ['Paguei 1500 no aluguel ontem', 'expense', 1500],
];

test('falha de transcrição não mostra uma confirmação de entendimento vazia', () => {
  const result = interpretFinancialMessage({ text: '', inputType: 'audio', transcriptionError: 'Não consegui transcrever esse áudio. Nada foi registrado.' }, now);
  assert.equal(result.action, 'help');
  assert.doesNotMatch(result.responseText, /Entendi|__/);
});
for (const [text, type, amount] of cases) {
  test(`interpreta texto e transcrição: ${text}`, () => {
    for (const inputType of ['text', 'audio']) {
      const result = interpretFinancialMessage({ text, inputType }, now);
      assert.equal(result.action, 'transaction', JSON.stringify(result));
      assert.equal(result.type, type);
      assert.equal(result.amount, amount);
      assert.equal(result.category, '', 'não deve inferir categoria pelo estabelecimento ou descrição');
      assert.match(result.confirmation, /Sem categoria/);
      assert.equal(result.confirmation.includes('🎙️'), inputType === 'audio');
    }
  });
}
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
