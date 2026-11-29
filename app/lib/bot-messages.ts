export const SHOPPING_HELP = `🛒 *Sua lista de compras*
Você pode falar ou escrever do seu jeito. Por exemplo:

*Adicionar:* “Anota leite e arroz” ou “Acabou a pasta de dente”.
*Consultar:* “O que falta comprar?” ou “Me mostra minha lista”.
*Dar baixa:* “Já comprei o leite”.
*Remover:* “Tira o arroz da lista”.

A lista é um lembrete: adicionar ou marcar como comprado *não registra uma despesa*. Para registrar um gasto, envie o valor, como “Gastei 25 reais no mercado”.`;

export const CATEGORY_HELP = `🏷️ *Como funcionam as categorias*
Quando o contexto estiver claro, eu categorizo: mercado → Alimentação; Uber → Transporte; salário → Salário.

Para escolher outra categoria, diga, por exemplo: “Gastei 50 no mercado, categoria Casa”. Sua escolha tem prioridade.
Para não categorizar, acrescente “sem categoria”. Se não houver contexto suficiente, também salvo como *Sem categoria*, sem adivinhar.

Você pode conferir e editar a categoria pelo site.`;

export const BOT_GUIDE = `👋 *Sou a Granize!*
Pode enviar texto ou áudio, sem decorar comandos.

💰 *Receitas e despesas*
“Recebi 2599 reais de salário”
“Gastei 35,90 no mercado”
Envie um lançamento por mensagem, com o valor e o que aconteceu.

🛒 *Lista de compras*
“Anota leite e arroz”
“O que falta comprar?”
“Já comprei o leite”
“Tira o arroz da lista”
A lista não registra gastos: para isso, informe o valor em outra mensagem.

📄 *Resumo em PDF*
“Me manda meu resumo”
Outros períodos e relatórios estão disponíveis no site.

🏷️ Uso o contexto para categorizar quando estiver claro. Você pode indicar “categoria Casa” ou “sem categoria”.

Envie *ajuda*, *ajuda com compras* ou *ajuda com categorias* quando precisar.`;

export function whatsappWelcome(name: string, siteUrl = "https://granize.netlify.app") {
  const firstName = name.trim().split(/\s+/)[0].replace(/[*_~`]/g, "");
  return `✅ *WhatsApp conectado${firstName ? `, ${firstName}` : ""}!*\n\nBem-vindo à Granize! Seu número já está vinculado à sua conta.\n\n${BOT_GUIDE}\n\nConfira os valores na confirmação que eu enviar. Se algo estiver incorreto, edite o lançamento no site: ${siteUrl}`;
}
