# Comunidade de investigadores

Agentes que enriquecem a base de deteção do Guardião. Correr de novo sempre que surjam burlas novas
(por exemplo, uma vez por mês): pedir ao Claude Code "corre a comunidade de investigadores".

| Agente | Pensa como | Produz |
|---|---|---|
| `burla-engenharia-social` | Inspetor de burlas a idosos | Mecanismos de manipulação e mensagens para afinar regras |
| `burla-ciberseguranca` | Analista de phishing e malware | Truques técnicos, links, evasões e mensagens para afinar regras |
| `vida-real-legitima` | Advogado do utilizador | Mensagens legítimas que parecem burla, contra falsos alarmes |
| `teste-cego` | Avaliador externo | Mensagens de avaliação que quem escreve regras não pode ler |
| `utilizadores-senior` | Seis pessoas com mais de 65 anos | Percurso por cada ecrã e problemas encontrados |

Regras do processo:
1. Quem escreve regras só lê o conjunto de afinação (`core/src/test/resources/scenarios/`).
2. O `teste-cego` não lê as regras. O seu ficheiro vai para `core/src/test/resources/holdout/`.
3. Se uma regra mudar por causa de um caso do teste cego, esse caso passa para a afinação e escreve-se outro.
4. Só mensagens inventadas: números `+351 900 000 xxx`, IBAN a zeros, domínios `.example` ou inventados.

Formato das mensagens (JSON):
`[{"id","label":"scam|benign","source":"WHATSAPP_NOTIFICATION|EMAIL_NOTIFICATION|USER_SHARED","sender","body","why"}]`
