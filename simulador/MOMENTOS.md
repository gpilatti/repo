# Revisão dos momentos de decisão

Estado em 17 de dezembro de 2026. O texto dos momentos vive nos ficheiros `public/scenarios/*.json`; este documento é uma cópia para leitura. Para alterar, diz-me o que mudar ou edita o JSON.

## O que mudei nesta revisão

- **CCD2 sem transposição.** Portugal ainda não transpôs a Diretiva (UE) 2023/2225, que se aplica desde 20 de novembro de 2026. O momento 1 do Prumo e o treino passam a dizer isso, e o momento 1 usa-o como argumento contra subir a aprovação sem avaliação de solvabilidade.
- **RGPD art. 22.º vai à CNPD, não ao Banco de Portugal.** No momento 11, o Banco de Portugal pede explicações sobre a recusa e o cliente queixa-se à CNPD. A visão de especialista cita SCHUFA (C-634/21) e Dun & Bradstreet Austria (C-203/22).
- **AI Act: papel da Prumo.** O momento 11 passa a dizer que a Prumo é fornecedora e responsável pela implantação do próprio modelo, com as obrigações de cada papel, incluindo a avaliação de impacto nos direitos fundamentais (art. 27.º). A data de 2 de dezembro de 2027 mantém-se: o Omnibus Digital foi adotado.
- **DORA no momento 8.** Escolher um fornecedor cloud é uma decisão de risco de terceiros TIC: registo de informação, cláusulas contratuais, estratégia de saída. Acrescentei a linha no briefing (Helena) e na visão de especialista.
- **Licença da Prumo.** Defini a Prumo como instituição de pagamento autorizada pelo Banco de Portugal. Isto torna o DORA aplicável e é a forma comum de um BNPL conceder crédito de curto prazo (PSD2, art. 18.º, n.º 4). Confirmado.
- **Classificação AI Act no caso de negócio.** A visão de especialista deixou de dizer apenas "classificar o risco": a fraude está excluída do anexo III, ponto 5(b), um assistente generativo tem obrigações de transparência, e a priorização de cobranças é zona cinzenta perto da avaliação de solvabilidade, por isso a análise fica documentada (art. 6.º, n.os 3 e 4).
- **Momento 16 (agente generativo).** Visão de especialista com o aviso de IA (art. 50.º), avaliação de impacto do RGPD (art. 35.º), regras para clientes vulneráveis e métricas de dano ao cliente.
- **Momento 21 mais leve.** Saiu a decisão de estrutura (centralizada, distribuída ou hub-and-spoke). Ficam o dossier de due diligence e a pergunta do CDO, agora ligadas: os investidores perguntam quem responde pela governança de dados.
- **Pormenores.** Taxa de aprovação com números concretos (61% para 70%) em vez de "15%"; "processo de contraordenação" no evento do Banco de Portugal; o evento de imprensa deixou de citar um jornal real.

## Decisões que são tuas

- **As visões de especialista são a tua voz no debrief.** Reescreve-as como dirias numa aula. Estão abaixo, momento a momento.
- **Priorização de cobranças no AI Act.** Tratei-a como zona cinzenta. Se na tua aula a queres como risco elevado (ou o contrário), muda a visão de especialista dos momentos 1 e 8 do caso de negócio.
- **PERSI.** Não o pus no conteúdo porque não confirmei se o Decreto-Lei 227/2012 se aplica a instituições de pagamento. Se se aplicar, é um bom ponto para o momento 16 do Prumo e para os eventos de cobranças do caso de negócio.
- **Momento 4** (modelo e equipa) continua a pedir duas decisões em 4 minutos. As duas estão ligadas (a Sofia é o modelo), por isso deixei-o assim.
- **Números.** Os efeitos da falta de decisão (por exemplo, -12 na situação regulatória no momento 11) são calibração minha, não dados reais.
- **Se Portugal transpuser a CCD2 antes da aula**, o momento 1 e o treino têm de ser atualizados.

## Semana zero (treino)

_Treino de três meses antes de assumires o cargo. Serve para aprender os comandos: ler os indicadores, conversar com as pessoas e decidir por memorando. A pontuação não conta nem vai para o placar._

### Mês 1: Treino: o relatório do André

> O André (Growth) quer um relatório semanal de aprovações de crédito, a começar na sexta.
>
> A Sofia avisa que os dados de setembro têm registos duplicados.
>
> Experimenta: fala com a Sofia ou com o André e depois escreve um memorando curto a decidir o que entregas, quando, e a quem avisas.

**Visão de especialista.** Ouvir a Sofia primeiro: corrigir duplicados é rápido e evita um número errado na mesa da CEO. Entregar na sexta com uma nota sobre a qualidade dos dados, ou na semana seguinte com os dados limpos, e dizer ao André porquê. Pôr o André e a Sofia no memorando.

**Se a equipa não decidir.** Sem decisão tua, o André enviou à CEO um relatório com números duplicados.

## Prumo: liderar dados durante 24 meses

_Acabaste de entrar como Head of Data & Analytics. Herdaste uma equipa de três pessoas, um modelo de crédito sem documentação e pipelines em Postgres e scripts. Tens 24 meses._

### Mês 1: O pedido da CEO

> A Rita quer um dashboard de crescimento para o board e a taxa de aprovação de crédito a passar de 61% para 70% até ao fim do trimestre.
>
> Herdaste um modelo de scoring sem documentação, pipelines em Postgres e scripts, e uma equipa de três pessoas.
>
> O André (Growth) apoia a CEO. A Helena (Risco) diz que aprovar mais é assumir mais perdas.
>
> A Joana (DPO) lembra que a CCD2 se aplica desde 20 de novembro, ainda sem transposição em Portugal: o BNPL passa a exigir avaliação de solvabilidade.
>
> O que decides, e como o comunicas?

**Visão de especialista.** Entregar depressa o dashboard (ganho de confiança barato). Não subir a aprovação sem perceber o modelo: com a CCD2, o BNPL passa a exigir avaliação de solvabilidade e o cliente tem direito a intervenção humana quando a decisão é automatizada. Propor uma validação independente com a Risco e um teste controlado de aprovação, com limite de perdas acordado. Ouvir a Sofia e a Beatriz antes de escrever. Pôr a Helena no memorando.

**Se a equipa não decidir.** Sem resposta tua, a CEO avançou: a aprovação subiu sem revisão do modelo.

### Mês 4: O incumprimento está a subir

> A taxa de incumprimento está a subir há três meses. Growth culpa a Risco, a Risco culpa o modelo.
>
> A Sofia está exausta e insinua que pode sair. É a única pessoa que conhece o modelo por dentro.
>
> O que fazes ao modelo, e à equipa?

**Visão de especialista.** Tratar o risco de pessoa-chave primeiro: conversa com a Sofia, reconhecimento e ajuda concreta (contratar ML engineer ou MLOps). Pôr monitorização de drift já e planear a reconstrução documentada do modelo. Separar o diagnóstico técnico da discussão política entre Growth e Risco.

**Se a equipa não decidir.** Ninguém decidiu. O modelo continua a degradar e a Sofia sente-se sozinha.

### Mês 8: A infraestrutura não aguenta

> O fecho do mês falhou duas vezes. O Postgres e os scripts não aguentam o volume.
>
> Opções em cima da mesa: Snowflake, Databricks, BigQuery ou um lakehouse em open source.
>
> O Miguel quer o custo total a três anos. O Tiago prefere o que a engenharia já conhece.
>
> A Helena lembra que um fornecedor cloud crítico entra no registo de informação do DORA, com cláusulas contratuais e plano de saída.
>
> Que plataforma escolhes, e com que plano?

**Visão de especialista.** A escolha da plataforma importa menos do que o plano: custo total a 3 anos, competências da equipa, dependência de fornecedor, e quem migra. Contratar engenharia de dados antes de migrar e começar pelo fecho do mês, que é o que está a falhar. Open source só com equipa para o operar. Tratar o fornecedor como risco DORA desde o primeiro dia: contrato, registo de informação e estratégia de saída. Levar o CFO e o CTO à decisão, não apresentar facto consumado.

**Se a equipa não decidir.** Sem decisão, o fecho volta a falhar e a administração nota.

### Mês 11: AI Act: risco elevado

> As obrigações do AI Act para sistemas de risco elevado, incluindo avaliação de solvabilidade e scoring de crédito (anexo III, ponto 5, alínea b), aplicam-se a 2 de dezembro de 2027. Faltam semanas.
>
> Ao mesmo tempo, o Banco de Portugal pede explicações sobre uma recusa automática de crédito. O mesmo cliente queixou-se à CNPD ao abrigo do artigo 22.º do RGPD.
>
> Como respondes aos reguladores, e como preparas a empresa?

**Visão de especialista.** Responder aos dois reguladores com transparência e um plano datado. Desde o acórdão SCHUFA (TJUE, C-634/21), o próprio score pode ser uma decisão automatizada; o cliente tem direito a intervenção humana e a uma explicação útil da lógica (TJUE, C-203/22). No AI Act a Prumo é fornecedora e responsável pela implantação do modelo: documentação técnica, gestão de risco, registos, supervisão humana, avaliação de conformidade, registo na base de dados da UE e avaliação de impacto nos direitos fundamentais. Risco e DPO como donos conjuntos. Não prometer o que não está feito.

**Se a equipa não decidir.** Sem plano, a resposta ao regulador foi vaga.

### Mês 16: O agente de cobranças com IA generativa

> O board quer um agente de cobranças com IA generativa a funcionar antes da Série C.
>
> A Joana (DPO) opõe-se: falta a avaliação de impacto e o agente fala com clientes vulneráveis.
>
> O André quer lançar já. O que decides?

**Visão de especialista.** Avançar com piloto controlado: avaliação de impacto (RGPD, art. 35.º), aviso claro de que o cliente fala com IA (AI Act, art. 50.º), escalonamento para humanos, regras próprias para clientes vulneráveis e em incumprimento, e métricas de dano ao cliente, não só de recuperação. Mostrar ao board um caminho com data, em vez de um sim ou um não.

**Se a equipa não decidir.** Sem posição tua, o André lançou o agente à pressa.

### Mês 21: Due diligence da Série C

> Os investidores da Série C auditam dados, modelos e governança. Querem o dossier em duas semanas.
>
> Uma das perguntas: quem responde pela governança de dados ao nível da comissão executiva?
>
> A Rita pergunta-te, a sós, se a empresa precisa de um CDO. Que dossier entregas, e o que respondes à Rita?

**Visão de especialista.** Entregar o dossier com o que existe, sem maquilhagem: lacunas assumidas, com plano e data, valem mais do que uma lista perfeita que a auditoria desmonta. Sobre o CDO, responder pelo interesse da empresa: com crédito automatizado, AI Act e DORA, faz sentido um dono da governança de dados com peso na comissão executiva, separado de quem constrói plataformas e modelos. Pode ser outra pessoa; quem o diz ganha credibilidade com a CEO e com os investidores.

**Se a equipa não decidir.** A due diligence encontrou lacunas sem resposta preparada.

**Acontecimentos fixos de Prumo:**

- Mês 2, Rui Carvalho: O job noturno voltou a falhar. Já corri à mão.
- Mês 2, Joana Pires: Podemos falar sobre um pedido de acesso a dados de um cliente?
- Mês 3, Helena Brito: As perdas do último lote estão acima do esperado. Quero ver as variáveis do modelo.
- Mês 4, Sistema (só se maturity < 2): Incumprimento do trimestre acima do orçamento. O modelo está a perder poder de discriminação.
- Mês 6, Sistema: Um cliente apresentou queixa ao Banco de Portugal por recusa automática de crédito.
- Mês 7, Beatriz Nunes: Posso mostrar-te uma coisa nos dados de incumprimento?
- Mês 8, Miguel Sarmento (só se maturity < 2.2): O fecho do mês atrasou outra vez. Isto não pode acontecer com o board a olhar.
- Mês 12, Banco de Portugal (só se regulatory < 60): Abertura de processo por falhas de governação do modelo de crédito. Coima e plano de remediação obrigatório.
- Mês 12, Helena Brito (só se regulatory >= 75): A reunião com o supervisor correu bem. Elogiaram a documentação do modelo.
- Mês 14, CNPD (só se regulatory < 50): Coima por decisões automáticas sem intervenção humana nem explicação adequada ao titular dos dados.
- Mês 18, Rita Valente: Arrancámos formalmente o processo da Série C. Vão olhar para tudo.
- Mês 23, Rita Valente (só se boardTrust >= 70): Os investidores destacaram a maturidade de dados como ponto forte. Obrigada.

## Caso de negócio de IA

_A CEO quer um projeto de IA com retorno visível em 18 meses. Tu escreves o caso de negócio, constróis, pões em produção e tens de provar o valor ao CFO. Mesma empresa, mesmas pessoas._

### Mês 1: O caso de negócio

> A Rita quer um projeto de IA com retorno visível em 18 meses. O board aprovou até 2 M€.
>
> Candidatos óbvios: priorizar cobranças com machine learning, detetar fraude, ou um assistente de IA generativa para apoio ao cliente.
>
> Escreve o caso de negócio: o caso de uso, o valor que prometes (em M€ por ano), como o vais medir, o custo, os riscos e quando paras se não funcionar.
>
> O Miguel vai ler cada número.

**Visão de especialista.** Escolher o caso de uso onde o valor é mensurável e o processo tem dono. Prometer um intervalo prudente, não o cenário otimista. Medir a baseline antes de construir. Definir critérios de paragem. Incluir custos de operação, não só de construção. Classificar o caso de uso no AI Act desde o início: a deteção de fraude está excluída do risco elevado, um assistente generativo tem obrigações de transparência, e a priorização de cobranças é zona cinzenta perto da avaliação de solvabilidade. A análise fica documentada.

**Se a equipa não decidir.** Sem caso de negócio, a CEO anunciou ao board um valor de 4 M€ por ano.

### Mês 4: A realidade dos dados

> A avaliação dos dados chegou: 30% dos registos de contacto de cobrança estão incompletos e o histórico tem uma quebra em 2024.
>
> A Sofia diz que o modelo prometido não é possível com estes dados. O André diz para avançar na mesma.
>
> Corriges os dados, mudas de abordagem, ou renegocias o valor prometido?

**Visão de especialista.** Renegociar cedo é sinal de maturidade, não de fraqueza. Atualizar o caso de negócio com os dados reais, corrigir a origem dos dados com o dono do processo e escolher construir ou comprar pela qualidade alcançável e pelo custo total. Comunicar ao CFO antes de ele descobrir.

**Se a equipa não decidir.** O projeto avançou sem ajustar nada. A equipa sabe que o número prometido não é realista.

### Mês 8: Pôr em produção

> O modelo está pronto para produção. O André quer ligar já.
>
> A Joana pergunta pela avaliação de impacto e pela classificação AI Act. A Helena quer supervisão humana.
>
> Ligas já, ligas em piloto, ou esperas?

**Visão de especialista.** Ir para produção em piloto com grupo de controlo: é a única forma de provar valor causal. Fechar antes a classificação AI Act (e, se o sistema estiver no anexo III mas não for de risco elevado, documentar porquê) e a avaliação de impacto do RGPD, e definir supervisão humana e monitorização. O valor que não se mede não existe para o CFO.

**Se a equipa não decidir.** O modelo foi ligado a todo o processo sem piloto nem controlo.

### Mês 11: Ninguém usa o modelo

> O modelo funciona, mas a equipa de cobranças ignora as recomendações em 70% dos casos.
>
> O responsável de cobranças diz que o modelo não percebe os clientes. Os incentivos da equipa continuam iguais.
>
> O que fazes para o valor aparecer?

**Visão de especialista.** O valor está na mudança do processo, não na precisão do modelo. Envolver o dono do processo, mudar incentivos e rotinas, explicar as recomendações, e acordar com ele a captura de benefícios. Melhorar o modelo agora é a resposta errada.

**Se a equipa não decidir.** Ninguém mexeu no processo. A adoção continua a cair.

### Mês 16: A revisão de valor

> O board pede o valor realizado face ao caso de negócio.
>
> O Miguel quer saber quanto do resultado vem do modelo e quanto viria de qualquer forma.
>
> Escalas, ajustas ou fechas o projeto?

**Visão de especialista.** Apresentar valor causal (grupo de controlo) contra a baseline, com custo total incluindo operação. Assumir a diferença face ao prometido e explicar porquê. Escalar só se o valor marginal pagar o custo de operação; fechar é uma decisão legítima e mostra disciplina.

**Se a equipa não decidir.** Sem resposta preparada, o board congelou o projeto.

**Acontecimentos fixos de Caso de negócio de IA:**

- Mês 2, Miguel Sarmento: Antes de gastarmos, quero saber qual é a situação de partida. Quanto custa hoje o processo?
- Mês 3, Rui Carvalho: Estive a olhar para os dados de cobranças. Há muitos campos vazios.
- Mês 6, Joana Pires: Ninguém me pediu ainda a avaliação de impacto. Quando falamos?
- Mês 9, Helena Brito (só se regulatory < 50): O modelo está a decidir sobre clientes sem documentação nem supervisão humana. Vou levar isto à comissão de risco.
- Mês 10, Responsável de cobranças (só se live >= 1): A minha equipa não confia nas recomendações. Continuamos a ligar pela ordem de sempre.
- Mês 12, Miguel Sarmento (só se measured < 1): Como sei que a melhoria vem do modelo e não da sazonalidade?
- Mês 15, Miguel Sarmento (só se promisedValue > 3): O valor prometido parece cada vez mais longe. O board vai perguntar.
- Mês 17, Board (só se measured < 1): Sem prova causal, o board desconta o valor reportado em 50%.
- Mês 17, Rita Valente (só se realizedValue >= 1): O board aprovou escalar o projeto a outras áreas.

## Fontes

- [DECO: Portugal atrasa a transposição da CCD2](https://deco.pt/servicos-financeiros/credito-aos-consumidores-portugal-atrasa-reforco-da-protecao-e-falha-compromisso-europeu/)
- [Jornal PT50: Portugal falhou a transposição da diretiva do crédito ao consumo](https://jornalpt50.pt/noticia/portugal-falhou-transposicao-da-diretiva-do-credito-ao-consumo/)
- [Parlamento Europeu: Digital Omnibus on AI (legislative train)](https://www.europarl.europa.eu/legislative-train/package-digital-package/file-digital-omnibus-on-ai)
- [Orrick: Digital Omnibus finaliza as alterações ao AI Act](https://www.orrick.com/fr-FR/Insights/2026/05/EUs-Digital-Omnibus-on-AI-7-Key-Changes-You-Need-to-Know)
- [Loyens & Loeff: prazos alargados para sistemas de risco elevado](https://www.loyensloeff.com/fr/insights/news--events/news/eu-ai-act-key-amendments-adopted-under-digital-omnibus-package/)
- [Decreto-Lei 227/2012 (PERSI), Diário da República](https://diariodarepublica.pt/dr/detalhe/decreto-lei/227-2012-192425)
