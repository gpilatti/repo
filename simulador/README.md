# Prumo: simulador de liderança de dados

Simulador para aulas com executivos. O jogador lidera dados numa fintech BNPL; decide em texto livre e o Claude interpreta as decisões e dá voz às pessoas. Os números vêm do motor (`public/engine.js`), nunca do modelo.

## Estrutura

- `public/`: site estático (HTML, CSS, módulos ES, sem build).
- `public/scenarios/*.json`: cenários. `prumo.json` é o jogo completo; `ai-business-case.json` herda o elenco e foca o business case de um projeto de IA.
- `functions/api/claude.js`: única função no servidor. Guarda a chave da API e valida os pedidos.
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
3. Na Anthropic Console, pôr um limite de gasto mensal na chave. Não existe ainda limite por sala.

## Dados

O jogo guarda o estado no navegador (localStorage). O servidor não guarda nada; o texto das decisões e das conversas é enviado à API da Anthropic.
