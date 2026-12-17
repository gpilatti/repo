# Prumo: simulador de liderança de dados

Simulador para aulas com executivos. O jogador lidera dados numa fintech BNPL; decide em texto livre e o Claude interpreta as decisões e dá voz às pessoas. Os números vêm do motor (`public/engine.js`), nunca do modelo.

## Estrutura

- `public/`: site estático (HTML, CSS, módulos ES, sem build).
- `public/scenarios/*.json`: cenários. `prumo.json` é o jogo completo; `ai-business-case.json` herda o elenco e foca o business case de um projeto de IA.
- `functions/api/claude.js`: chama a API da Anthropic. Guarda a chave e valida os pedidos.
- `functions/api/room.js`: recebe a pontuação de cada equipa e serve o placar da sala (KV).
- `public/placar.html`: placar para projetar.
- `test/`: testes do motor e da função (`npm test`) e um e2e com Playwright (`node test/e2e.cjs`).
- `mockup.html`: maquete de referência, não é publicada.

## Correr localmente

```bash
npm install
```

```bash
npm test
```

```bash
ANTHROPIC_API_KEY=... GAME_KEY=... npx wrangler pages dev public
```

## Publicar no Cloudflare Pages

1. Criar um projeto Pages ligado a este repositório, com diretório raiz `simulador`, sem comando de build e diretório de saída `public`. A pasta `functions/` é detetada automaticamente.
2. Em Settings, Variables and Secrets, definir `ANTHROPIC_API_KEY` (secret) e `GAME_KEY` (o código de turma que os alunos escrevem no início).
3. Criar um namespace KV (por exemplo `simulador-salas`) e ligá-lo ao projeto em Settings, Bindings, com o nome `ROOMS`.
4. Na Anthropic Console, pôr um limite de gasto mensal na chave. Não existe ainda limite por sala.

## Em aula

1. Abrir `/placar.html`, gerar um código e projetar a página.
2. Os alunos abrem o endereço que aparece no placar, escrevem o nome da equipa e o código da turma e carregam em "Fazer o treino primeiro". A semana zero (`public/scenarios/semana-zero.json`) tem uma visita guiada, três meses de jogo e um momento de decisão. Não conta, não vai para o placar e não pede debrief ao Claude.
3. No fim do treino, "Começar o jogo a sério" volta ao início com a equipa e a sala preenchidas. Escolhem o cenário e o modo aula.
4. Cada equipa publica a pontuação ao fim de cada mês de jogo; o placar atualiza a cada 15 segundos (um mês de jogo).

Limites do plano gratuito do KV: 1000 escritas e 1000 listagens por dia. Uma turma de 10 equipas faz cerca de 250 escritas por jogo, e o placar aberto durante uma hora faz cerca de 240 listagens. Dá para duas ou três aulas por dia; acima disso, o plano Workers Paid (5 USD por mês).

## Dados

O jogo guarda o estado no navegador (localStorage). O servidor guarda só nome da equipa, cargo e pontuação de cada sala, durante 30 dias; o texto das decisões e das conversas é enviado à API da Anthropic.
