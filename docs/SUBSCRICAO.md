# Subscrição

Estado: **pagamentos ligados ao motor da Fase 11** (Firestore em tempo real + Cloud Functions). Falta a Fase 12 (estado agendado, lembretes, benefícios, política visível) e o contrato com o fornecedor real (T1). Ver [`13. VALIDACAO_FASE11.md`](./13.%20VALIDACAO_FASE11.md).

## O que existe

| Peça | Ficheiro |
|---|---|
| Catálogo de reserva, benefícios, métodos de pagamento, dados da demo | `apps/mobile/src/config/subscricao.js` |
| Funções puras (estados, prazos, reembolso, validações, formatação) | `apps/mobile/src/utils/subscricao.js` |
| Estado da subscrição para toda a app (inclui «há subscrição activa?») | `apps/mobile/src/context/ContextoSubscricao.js` |
| Serviço Firebase dos pagamentos (tempo real, chamadas, upload do comprovativo) | `apps/mobile/src/services/firebase/pagamentos.js` |
| «Servidor» simulado (**só** sessão demo) | `apps/mobile/src/utils/subscricaoSimulada.js` |
| Ecrãs: Subscrição · Pagamento · Estado do pagamento | `apps/mobile/src/screens/Subscricao/` |
| Motor de pagamentos (Functions) | `firebase/functions/pagamentos/` |
| Revisão de comprovativos e reembolsos | Back-office › **Pagamentos** (só administradores) |

### O que acontece em cada tipo de sessão

- **Demo (convidado):** servidor simulado no telemóvel, sem Firebase. Os dados bancários mostrados são **fictícios** (`DADOS_DEMO`). Mesmos números de teste do fornecedor simulado das Functions.
- **Conta real:** a subscrição (`utilizadores/{uid}/subscricao/actual`) e os pagamentos (`pagamentos/*`) chegam **em tempo real**; criar, cancelar, verificar, enviar comprovativo e pedir reembolso são Cloud Functions.

## Regras

1. **O servidor decide o preço.** A app só diz que plano e que método; qualquer `valor`/`preco` que enviasse seria ignorado. O valor fica congelado no pagamento.
2. **Dados bancários e entidade nunca ficam na app:** vêm no próprio documento do pagamento (escrito pelo servidor, a partir da configuração do ambiente / do fornecedor).
3. **Só o servidor escreve** em `pagamentos` e na subscrição (regras do Firestore). Ao confirmar um pagamento, o motor activa ou **prolonga** a subscrição na mesma transacção (renovar antes de acabar não perde dias).
4. **Benefícios:** só passam de `EM_BREVE` a `ACTIVO` (em `BENEFICIOS`) quando a funcionalidade existir. Hoje só «sem anúncios» está activo.
5. **Cache:** a última subscrição conhecida fica no dispositivo para os benefícios valerem sem rede.

## Estados do pagamento

Os cinco do servidor: `PENDENTE` → `PAGO` · `RECUSADO` · `EXPIRADO` · `CANCELADO`.
«**Em validação**» não é um estado: é `PENDENTE` com `comprovativo.estado = EM_ANALISE` (transferência com comprovativo por decidir; não expira). Um `PENDENTE` fora de prazo é mostrado como `EXPIRADO` (`estadoEfectivo`) até o job o marcar.

## Os três métodos

| Método | Fluxo |
|---|---|
| **Multicaixa Express** | O utilizador indica o número; aprova o pedido na app Multicaixa Express (prazo 10 min). O ecrã **ouve o documento**: muda sozinho quando o webhook confirma; «Já aprovei» pede ao servidor que consulte o fornecedor já. |
| **Referência** | O fornecedor gera entidade + referência; prazo 3 dias; paga em ATM, Multicaixa Express ou internet banking. |
| **Transferência** | A app mostra a conta Deeko (do servidor) e a descrição `DEEKO-XXXXXX`. O utilizador envia **foto do comprovativo + n.º da operação** → em validação → a equipa **aprova** (conferindo o valor) ou **rejeita** com motivo (até 3 envios). |

## Cancelamento e reembolso

- Cancelar só antes de pagar (e fora de «em validação»). Se o cliente pagar depois de cancelar/expirar, o fornecedor confirma na mesma e o pagamento fica `PAGO` marcado «a rever» (pagamento tardio).
- **Reembolso:** o utilizador pede até **7 dias** depois de pagar (uma vez, com motivo); a equipa pode reembolsar a qualquer altura. É **total e manual**: a equipa devolve por transferência e regista a referência; a subscrição perde os dias desse pagamento.

## Ciclo de vida (Fase 12)

`utilizadores/{uid}/subscricao/actual` — só o **servidor** escreve.

| Estado | Quando | Benefícios |
|---|---|---|
| `ACTIVA` | pagamento confirmado (o motor da Fase 11 cria ou **prolonga** a partir do fim actual) | sim, até ao `fim` |
| `EXPIRADA` | chegou ao `fim` sem renovar. A Function `subscricoesExpirar` (cada 15 min) marca-a | não |
| `CANCELADA` | terminou **antes** do fim: reembolso sem dias que sobrem (`motivoFim: REEMBOLSO`) ou cancelada pela equipa (`motivoFim: EQUIPA`) | não |

- **Sem renovação automática**: o utilizador não «cancela», deixa acabar. Pagar de novo (mesmo `EXPIRADA`/`CANCELADA`) reactiva a partir de **agora**; renovar com a subscrição activa soma os dias.
- **Coerência com a app:** a app decide pela **data** (`estado === ACTIVA` e `fim > agora`), não só pelo estado gravado, e um temporizador re-avalia no instante do `fim`. Por isso os anúncios voltam à hora certa, sem esperar pelo job (≤ 15 min). O job existe para gravar o estado, avisar e o back-office ver a verdade.
- **Reinstalar:** a subscrição vive no Firestore (cache local é só optimização). Até a app saber se a conta é subscritora (`subscricaoPronta`), a faixa **não** mostra anúncios: quem pagou não vê anúncios a piscar.
- **Avisos (Fase 8, não se desligam; o push respeita o interruptor geral):** `SUBSCRICAO_A_EXPIRAR` (diário às 10:30 de Luanda, quando faltam ≤ 3 dias; uma vez por período — a chave é o `fim`), `SUBSCRICAO_EXPIRADA`, `SUBSCRICAO_CANCELADA` (só pela equipa: o reembolso já tem o seu aviso). Todos abrem o ecrã Subscrição. O **motivo interno** de um cancelamento nunca vai ao utilizador.
- **Conta eliminada:** a subscrição apaga-se com a conta (os pagamentos ficam, anonimizados).
- **Índice:** a Function usa uma consulta de grupo `subscricao` (`estado` + `fim`) — `firebase/firestore.indexes.json` (faz deploy dos índices antes das Functions).

## Benefícios

Fonte única: `BENEFICIOS` em `apps/mobile/src/config/subscricao.js`. Hoje só **«Experiência sem anúncios»** é `ACTIVO`. «Estatísticas avançadas» e «Vantagens na Fezada» são `EM_BREVE` e **só passam a `ACTIVO` quando a funcionalidade existir**: o código que a bloqueia deve usar `temBeneficio('id')` (do `ContextoSubscricao`; só devolve `true` com subscrição activa **e** benefício `ACTIVO`). O teste `apps/mobile/__tests__/subscricaoFase12.test.js` falha se se activar um sem actualizar a lista de implementados.

## Política de cancelamento e reembolso (visível na app)

Texto em `apps/mobile/src/config/politicaSubscricao.js` (ecrã **Cancelamento e reembolso**, ligado da Subscrição, do Pagamento e do Estado do pagamento). Usa as mesmas constantes do código (`REEMBOLSO_JANELA_DIAS`), e um teste confere que coincide com o servidor. ⚠️ É um texto operacional escrito a partir do comportamento real: **o jurídico deve revê-lo** antes do lançamento (prazos legais de livre resolução, dados do titular, contacto de apoio — a app ainda não tem um canal de suporte para o apontar).

## Back-office

- **Subscrições** (só administradores): métricas (activas, a acabar em 7 dias, expiradas, canceladas), filtros, ficha com os dados do utilizador (consulta auditada) e **Cancelar subscrição** (motivo obrigatório, auditado, avisa o utilizador, **não devolve dinheiro** — reembolsos continuam em Pagamentos).
- **Planos e preços** (já existia): alterar um preço só afecta pagamentos novos.
- **Utilizadores › ficha** mostra o estado da subscrição.
- **Painel** mostra subscritores activos e subscrições a acabar.
