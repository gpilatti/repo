# Prumo: simulador de liderança de dados

Simulador para aulas com executivos. O jogador lidera dados numa fintech BNPL; decide em texto livre e o Claude interpreta as decisões e dá voz às pessoas. Os números vêm do motor (`public/engine.js`), nunca do modelo.

## Estrutura

- `public/`: site estático (HTML, CSS, módulos ES, sem build).
- `public/scenarios/*.json`: cenários. `prumo.json` é o jogo completo; `ai-business-case.json` herda o elenco e foca o business case de um projeto de IA.
- `functions/api/claude.js`: chama a API da Anthropic. Guarda a chave e valida os pedidos.
- `functions/api/room.js`: recebe a pontuação de cada equipa e serve o placar da sala (KV).
- `public/placar.html`: placar para projetar.
- `public/consola.html`: consola do facilitador (detalhe das equipas, decisões por momento, pausar, retomar e terminar o jogo).
- `test/`: testes do motor e da função (`npm test`) e um e2e com Playwright (`node test/e2e.cjs`).
- `mockup.html`: maquete de referência, não é publicada.

## Correr localmente

```bash
npm install
```

```bash
npm test
```

Os segredos para testar localmente vão num ficheiro `.dev.vars` (ignorado pelo git), uma linha por variável, por exemplo `GAME_KEY=turma`.

```bash
npx wrangler dev
```

## Publicar no Cloudflare (Workers)

O projeto publica-se como Worker com ficheiros estáticos (`wrangler.jsonc` e `worker.js`). A pasta `functions/` continua a servir para Cloudflare Pages, se um dia for preciso.

1. Workers & Pages, abrir o Worker `simulador` (ou criar um, ligado ao repositório, com esse nome exato).
2. Settings, Build: ramo `claude/inspiring-feynman-tihoak`, diretório raiz `simulador`, build command `npm ci`, deploy command `npx wrangler deploy`.
3. Settings, Variables and Secrets: `ANTHROPIC_API_KEY`, `GAME_KEY` (o código de turma que os alunos escrevem no início) e `FACILITATOR_KEY` (só para o facilitador, diferente do `GAME_KEY`), todos do tipo Secret.
4. O KV `ROOMS` é criado pelo Wrangler no primeiro deploy; não é preciso criá-lo à mão.
5. Na Anthropic Console, pôr um limite de gasto mensal na chave. Não existe ainda limite por sala.
6. Voltar a publicar (Deployments, Retry) depois de criar os segredos.

## Em aula

1. Abrir `/placar.html`, gerar um código e projetar a página. No portátil, abrir `/consola.html?sala=CODIGO` com a chave do facilitador.
2. Os alunos abrem o endereço que aparece no placar, escrevem o nome da equipa e o código da turma e carregam em "Fazer o treino primeiro". A semana zero (`public/scenarios/semana-zero.json`) tem uma visita guiada, três meses de jogo e um momento de decisão. Não conta, não vai para o placar e não pede debrief ao Claude.
3. No fim do treino, "Começar o jogo a sério" volta ao início com a equipa e a sala preenchidas. Escolhem o cenário e o modo aula.
4. Cada equipa publica a pontuação ao fim de cada mês de jogo; o placar atualiza a cada 15 segundos (um mês de jogo).
5. Na consola: "Pausar todas as equipas" pára o relógio e a contagem de todos (para explicar algo à turma), "Retomar" devolve-os, e "Terminar o jogo" acaba o jogo de todas as equipas no mês em que estão, para cumprir os 30 minutos. As equipas recebem a ordem em até 10 segundos. Na secção "Momento a momento" está o que cada equipa decidiu em cada momento, para o debrief.

Limites do plano gratuito do KV: 1000 escritas, 1000 listagens e 100 000 leituras por dia. Uma turma de 10 equipas faz cerca de 250 escritas por jogo. Durante uma hora, o placar faz cerca de 240 listagens e a consola cerca de 120; cada aluno lê o estado da sala a cada 10 segundos (leituras, que chegam bem). Dá para duas aulas por dia; acima disso, o plano Workers Paid (5 USD por mês).

## Dados

O jogo guarda o estado no navegador (localStorage). O servidor guarda, por sala e durante 30 dias, o nome da equipa, o cargo, a pontuação e um resumo de cada decisão escrito pelo Claude (nunca o texto do memorando nem as conversas). Só a consola, com a chave do facilitador, vê os resumos; o texto das decisões e das conversas é enviado à API da Anthropic.
