'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarBd } = require('./bdFalsa');
const { criarServicoSubscricoes } = require('../subscricao/servico');
const { criarHandlersSubscricoes } = require('../subscricao/handlers');
const M = require('../subscricao/modelo');
const { criarOrigemSubscricao } = require('../pagamentos/origens');
const { criarGatilhos } = require('../notificacoes/gatilhos');
const { criarServicoNotificacoes } = require('../notificacoes/servico');
const C = require('../notificacoes/catalogo');
const { PERMISSOES, podeFazer } = require('../admin/papeis');
const { criarServicoAdmin } = require('../admin/servico');
const { criarHandlersAdmin } = require('../admin/handlers');
const { preparar } = require('./ajudas');

const AGORA = Date.UTC(2026, 10, 8, 10, 0, 0); // 8/11/2026 10:00 UTC
const DIA = 86400e3;
const log = { info() {}, warn() {}, error() {} };
const codigo = p => p.then(() => null, e => e.code);
const caminho = uid => `utilizadores/${uid}/subscricao/actual`;

function montar() {
  const bd = criarBd();
  let relogio = AGORA;
  const agora = () => relogio;
  const servico = criarServicoSubscricoes({ db: bd, agora, log });
  const origem = criarOrigemSubscricao({ db: bd });
  /** Aplica um pagamento «PAGO» de `dias` dias (o que o motor da Fase 11 faz ao confirmar). */
  const pagar = (uid, { dias = 30, plano = 'mensal', nome = 'Mensal', id = `${uid}-p${relogio}` } = {}) => bd.runTransaction(async t => {
    const pagamento = { id, utilizadorId: uid, origem: { tipo: 'SUBSCRICAO', id: plano, meta: { planoId: plano, planoNome: nome, duracaoDias: dias } } };
    const ctx = await origem.lerParaAplicar(t, pagamento);
    return origem.aplicarPago(t, ctx, pagamento, { instanteMs: relogio });
  });
  const reembolsar = (uid, dias = 30) => bd.runTransaction(async t => {
    const pagamento = { id: `${uid}-r`, utilizadorId: uid, origem: { meta: { duracaoDias: dias } } };
    const ctx = await origem.lerParaAplicar(t, pagamento);
    return origem.aplicarReembolso(t, ctx, pagamento, { instanteMs: relogio });
  });
  const sub = uid => bd.ler(caminho(uid));
  return { bd, servico, pagar, reembolsar, sub, agora, avancar: ms => { relogio += ms; }, definirAgora: ms => { relogio = ms; } };
}
const comSub = (bd, uid, extra = {}) => bd.escrever(caminho(uid), { planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', inicio: new Date(AGORA - 20 * DIA), fim: new Date(AGORA + 10 * DIA), ...extra });

// ============================================================================ modelo
test('modelo: estados, estado efectivo (ACTIVA vencida já é EXPIRADA na prática) e janela do lembrete', () => {
  assert.deepEqual(M.ESTADOS, ['ACTIVA', 'EXPIRADA', 'CANCELADA']);
  const viva = { estado: 'ACTIVA', fim: new Date(AGORA + DIA) };
  assert.equal(M.estadoEfectivo(viva, AGORA), 'ACTIVA');
  assert.equal(M.estaActiva(viva, AGORA), true);
  assert.equal(M.estadoEfectivo({ ...viva, fim: new Date(AGORA - 1) }, AGORA), 'EXPIRADA'); // o job ainda não correu
  assert.equal(M.estadoEfectivo({ ...viva, fim: new Date(AGORA) }, AGORA), 'EXPIRADA'); // no instante exacto do fim já acabou
  assert.equal(M.estadoEfectivo({ estado: 'CANCELADA', fim: new Date(AGORA + DIA) }, AGORA), 'CANCELADA');
  assert.equal(M.estadoEfectivo({ estado: 'EXPIRADA', fim: new Date(AGORA + DIA) }, AGORA), 'EXPIRADA');
  assert.equal(M.estadoEfectivo(null, AGORA), null);
  assert.equal(M.estadoEfectivo({ estado: 'XPTO', fim: new Date(AGORA + DIA) }, AGORA), null);
  assert.equal(M.porExpirar({ ...viva, fim: new Date(AGORA - 1) }, AGORA), true);
  assert.equal(M.porExpirar(viva, AGORA), false);
  assert.equal(M.porExpirar({ estado: 'EXPIRADA', fim: new Date(AGORA - 1) }, AGORA), false);

  const com = dias => ({ estado: 'ACTIVA', fim: new Date(AGORA + dias * DIA) });
  assert.equal(M.precisaDeAviso(com(2), AGORA), true);
  assert.equal(M.precisaDeAviso(com(3), AGORA), true); // exactamente 3 dias: dentro
  assert.equal(M.precisaDeAviso(com(3.01), AGORA), false);
  assert.equal(M.precisaDeAviso(com(-0.1), AGORA), false); // já acabou: não se avisa «a acabar»
  assert.equal(M.precisaDeAviso({ ...com(2), estado: 'CANCELADA' }, AGORA), false);
  assert.equal(M.precisaDeAviso({ ...com(2), lembreteFim: com(2).fim }, AGORA), false); // já avisada neste período
  assert.equal(M.precisaDeAviso({ ...com(2), lembreteFim: new Date(AGORA - 20 * DIA) }, AGORA), true); // aviso de um período antigo não conta

  // Dia civil em Luanda (UTC+1): 23:30 UTC de 8/11 já é 9/11.
  assert.equal(M.dataEmLuanda(Date.UTC(2026, 10, 8, 23, 30)), '09/11');
  assert.equal(M.dataEmLuanda(Date.UTC(2026, 11, 31, 10, 0)), '31/12');
  assert.equal(C.dataEmLuanda(Date.UTC(2026, 10, 8, 23, 30)), M.dataEmLuanda(Date.UTC(2026, 10, 8, 23, 30)));
});

// ============================================================================ expirar
test('expirar: só marca as ACTIVAS que passaram do fim; as outras ficam como estão; repetir não muda nada', async () => {
  const { bd, servico, sub } = montar();
  comSub(bd, 'vencida1', { fim: new Date(AGORA - 5 * DIA) });
  comSub(bd, 'vencida2', { fim: new Date(AGORA - 1) });
  comSub(bd, 'viva', { fim: new Date(AGORA + DIA) });
  comSub(bd, 'jaexpirada', { estado: 'EXPIRADA', fim: new Date(AGORA - 9 * DIA) });
  comSub(bd, 'cancelada', { estado: 'CANCELADA', fim: new Date(AGORA - 2 * DIA), motivoFim: 'REEMBOLSO' });

  const r = await servico.expirar();
  assert.deepEqual(r, { encontradas: 2, expiradas: 2, falhas: 0 });
  assert.equal(sub('vencida1').estado, 'EXPIRADA');
  assert.equal(sub('vencida1').expiradaEm.getTime(), AGORA);
  assert.equal(sub('vencida1').fim.getTime(), AGORA - 5 * DIA); // o fim original não se mexe
  assert.equal(sub('vencida1').planoNome, 'Mensal'); // o resto do documento mantém-se
  assert.equal(sub('vencida2').estado, 'EXPIRADA');
  assert.equal(sub('viva').estado, 'ACTIVA');
  assert.equal(sub('jaexpirada').estado, 'EXPIRADA');
  assert.equal(sub('cancelada').estado, 'CANCELADA');
  assert.equal(sub('cancelada').motivoFim, 'REEMBOLSO');

  assert.deepEqual(await servico.expirar(), { encontradas: 0, expiradas: 0, falhas: 0 });
});

test('expirar: percorre mais do que uma página (cursor) sem deixar nenhuma para trás', async () => {
  const { bd, servico } = montar();
  const n = M.LIMITES.LOTE * 2 + 37;
  for (let i = 0; i < n; i += 1) comSub(bd, `u${String(i).padStart(4, '0')}`, { fim: new Date(AGORA - (i + 1) * 60000) });
  const r = await servico.expirar();
  assert.equal(r.expiradas, n);
  assert.equal(bd.listar('utilizadores/u0000/subscricao').length, 1);
  assert.equal([...bd.docs.values()].filter(d => d.estado === 'ACTIVA').length, 0);
});

test('expirar: um pagamento que renova ao mesmo tempo nunca perde — fica ACTIVA com o novo período', async () => {
  const { bd, servico, pagar, sub } = montar();
  comSub(bd, 'ana', { fim: new Date(AGORA - 60000) });
  await Promise.all([servico.expirar(), pagar('ana', { dias: 30 })]);
  assert.equal(sub('ana').estado, 'ACTIVA');
  assert.equal(sub('ana').fim.getTime(), AGORA + 30 * DIA); // venceu há 1 min: conta a partir de agora
  assert.equal(sub('ana').expiradaEm, undefined); // o set do motor reescreve o documento todo
});

test('ciclo completo: pagar → activa; passar o prazo → expirada; pagar de novo → activa a partir de agora; reembolso → cancelada', async () => {
  const { bd, servico, pagar, reembolsar, sub, avancar } = montar();
  await pagar('ana', { dias: 30 });
  assert.equal(sub('ana').estado, 'ACTIVA');
  assert.equal(sub('ana').fim.getTime(), AGORA + 30 * DIA);
  assert.equal(M.estaActiva(sub('ana'), AGORA), true);

  avancar(31 * DIA);
  assert.equal(M.estaActiva(sub('ana'), AGORA + 31 * DIA), false); // coerente antes mesmo do job
  await servico.expirar();
  assert.equal(sub('ana').estado, 'EXPIRADA');

  await pagar('ana', { dias: 30, id: 'ana-p2' });
  assert.equal(sub('ana').estado, 'ACTIVA');
  assert.equal(sub('ana').fim.getTime(), AGORA + 31 * DIA + 30 * DIA); // de agora, não do fim antigo
  assert.equal(sub('ana').inicio.getTime(), AGORA + 31 * DIA);

  await reembolsar('ana', 30);
  assert.equal(sub('ana').estado, 'CANCELADA');
  assert.equal(sub('ana').motivoFim, 'REEMBOLSO');
  assert.ok(sub('ana').canceladaEm);

  // Mesmo CANCELADA, pagar de novo reactiva.
  await pagar('ana', { dias: 90, plano: 'trimestral', nome: 'Trimestral', id: 'ana-p3' });
  assert.equal(sub('ana').estado, 'ACTIVA');
  assert.equal(sub('ana').motivoFim, undefined);
  assert.equal(sub('ana').planoNome, 'Trimestral');
});

// ============================================================================ lembretes
test('lembrete: só quem está a ≤ 3 dias do fim, uma vez por período; renovar abre um período novo', async () => {
  const { bd, servico, pagar, sub, avancar } = montar();
  comSub(bd, 'perto', { fim: new Date(AGORA + 2 * DIA) });
  comSub(bd, 'limite', { fim: new Date(AGORA + 3 * DIA) });
  comSub(bd, 'longe', { fim: new Date(AGORA + 10 * DIA) });
  comSub(bd, 'vencida', { fim: new Date(AGORA - DIA) });
  comSub(bd, 'cancelada', { estado: 'CANCELADA', fim: new Date(AGORA + DIA) });

  const lista = await servico.paraAvisar();
  assert.deepEqual(lista.map(x => x.uid).sort(), ['limite', 'perto']);
  const perto = lista.find(x => x.uid === 'perto');
  assert.deepEqual(perto, { uid: 'perto', planoNome: 'Mensal', fimMs: AGORA + 2 * DIA, dias: 2 });

  assert.equal(await servico.marcarAviso('perto', perto.fimMs), true);
  assert.equal(sub('perto').lembreteFim.getTime(), AGORA + 2 * DIA);
  assert.deepEqual((await servico.paraAvisar()).map(x => x.uid), ['limite']); // já não volta a sair

  // Renovou entretanto: marcar o período antigo não faz nada (e o aviso do período novo, quando chegar, sai).
  await pagar('perto', { dias: 30 });
  assert.equal(await servico.marcarAviso('perto', perto.fimMs), false);
  assert.equal(sub('perto').lembreteFim, undefined);
  avancar(30 * DIA);
  assert.ok((await servico.paraAvisar()).some(x => x.uid === 'perto'));
});

test('lembrete: faltar menos de um dia conta como 1 dia (nunca «0 dias»)', async () => {
  const { bd, servico } = montar();
  comSub(bd, 'u1', { fim: new Date(AGORA + 3600e3) });
  assert.equal((await servico.paraAvisar())[0].dias, 1);
});

// ============================================================================ cancelar (equipa)
test('cancelar (equipa): termina já, guarda antes/depois para a auditoria e NÃO escreve o motivo no documento do utilizador', async () => {
  const { bd, servico, sub } = montar();
  comSub(bd, 'ana');
  const r = await servico.cancelar({ uid: 'staff' }, { uid: 'ana' });
  assert.equal(sub('ana').estado, 'CANCELADA');
  assert.equal(sub('ana').fim.getTime(), AGORA);
  assert.equal(sub('ana').motivoFim, 'EQUIPA');
  assert.equal(sub('ana').canceladaEm.getTime(), AGORA);
  assert.equal(r.antes.estado, 'ACTIVA');
  assert.equal(r.antes.fim.getTime(), AGORA + 10 * DIA);
  assert.equal(r.depois.estado, 'CANCELADA');
  assert.equal(Object.keys(sub('ana')).some(k => /motivoTexto|nota|motivo$/.test(k)), false);

  assert.equal(await codigo(servico.cancelar({ uid: 'staff' }, { uid: 'ana' })), 'failed-precondition'); // já cancelada
});

test('cancelar (equipa): sem subscrição, expirada, ou uid inválido -> recusado e nada muda', async () => {
  const { bd, servico, sub } = montar();
  comSub(bd, 'velha', { fim: new Date(AGORA - DIA) }); // ACTIVA só no papel: já acabou
  comSub(bd, 'exp', { estado: 'EXPIRADA', fim: new Date(AGORA - DIA) });
  assert.equal(await codigo(servico.cancelar({}, { uid: 'ninguem' })), 'not-found');
  assert.equal(await codigo(servico.cancelar({}, { uid: 'velha' })), 'failed-precondition');
  assert.equal(await codigo(servico.cancelar({}, { uid: 'exp' })), 'failed-precondition');
  for (const uid of [undefined, '', 'a/b', 'a b', 5, 'x'.repeat(200)]) assert.equal(await codigo(servico.cancelar({}, { uid })), 'invalid-argument');
  assert.equal(sub('velha').estado, 'ACTIVA');
  assert.equal(sub('exp').estado, 'EXPIRADA');
});

test('conta eliminada: a subscrição apaga-se com a conta (idempotente)', async () => {
  const { bd, servico } = montar();
  comSub(bd, 'ana');
  assert.deepEqual(await servico.apagarDoUtilizador('ana'), { apagadas: 1 });
  assert.equal(bd.ler(caminho('ana')), undefined);
  assert.deepEqual(await servico.apagarDoUtilizador('ana'), { apagadas: 0 });
});

// ============================================================================ handlers
test('handlers: cancelar exige o papel, motivo e uid; audita com o motivo; a agendada devolve o resumo', async () => {
  const { bd, servico } = montar();
  comSub(bd, 'ana');
  const auditado = [];
  const autorizados = [];
  const h = criarHandlersSubscricoes({
    servico,
    autorizar: async (r, accao) => {
      autorizados.push(accao);
      if (!r.auth?.uid) throw Object.assign(new Error('x'), { code: 'permission-denied' });
      return { uid: r.auth.uid, email: 'a@b.c', papeis: { admin: true } };
    },
    auditar: async (base, efeito) => { auditado.push(base); return efeito(); },
    log,
  });
  assert.equal(await codigo(h.adminCancelarSubscricao({ data: { uid: 'ana', motivo: 'Abuso dos termos' } })), 'permission-denied');
  const pedido = data => ({ auth: { uid: 'staff' }, data });
  assert.equal(await codigo(h.adminCancelarSubscricao(pedido({ uid: 'ana' }))), 'invalid-argument'); // sem motivo
  assert.equal(await codigo(h.adminCancelarSubscricao(pedido({ uid: 'ana', motivo: 'abc' }))), 'invalid-argument');
  assert.equal(await codigo(h.adminCancelarSubscricao(pedido({ motivo: 'Abuso dos termos' }))), 'invalid-argument');
  assert.equal(bd.ler(caminho('ana')).estado, 'ACTIVA');
  assert.equal(auditado.length, 0); // pedidos inválidos nem chegam à auditoria

  const r = await h.adminCancelarSubscricao(pedido({ uid: 'ana', motivo: 'Abuso dos termos' }));
  assert.equal(r.depois.estado, 'CANCELADA');
  assert.equal(bd.ler(caminho('ana')).estado, 'CANCELADA');
  assert.equal(autorizados.length, 5); // a autorização é sempre o 1.º passo
  assert.ok(autorizados.every(a => a === 'subscricoes'));
  assert.equal(auditado.length, 1);
  assert.equal(auditado[0].accao, 'SUBSCRICAO_CANCELAR');
  assert.equal(auditado[0].entidadeId, 'ana');
  assert.equal(auditado[0].motivo, 'Abuso dos termos');

  comSub(bd, 'velha', { fim: new Date(AGORA - DIA) });
  assert.deepEqual(await h.expirarSubscricoes(), { encontradas: 1, expiradas: 1, falhas: 0 });
  const ev = { params: { uid: 'ana' } };
  assert.deepEqual(await h.aoEliminarUtilizador(ev), { apagadas: 1 });
});

test('permissões: cancelar subscrições e gerir anúncios é só para administradores', () => {
  for (const accao of ['subscricoes', 'anuncio']) {
    assert.deepEqual(PERMISSOES[accao], []);
    assert.equal(podeFazer({ admin: true }, accao), true);
    for (const papel of ['moderador', 'parceiros', 'balcao']) assert.equal(podeFazer({ [papel]: true }, accao), false, `${papel} ${accao}`);
  }
});

// ============================================================================ notificações
const ev = (uid, antes, depois) => ({ params: { uid, id: 'actual' }, data: { before: { data: () => antes }, after: { data: () => depois } } });

test('notificações: expirada e cancelada pela equipa avisam uma vez; renovação e reembolso não avisam aqui', async () => {
  const enviadas = [];
  const g = criarGatilhos({ db: criarBd(), notificacoes: { notificar: async n => { enviadas.push(n); return { resultado: 'ENVIADA' }; } }, log });
  const fim = new Date(AGORA - 60000);
  const viva = { estado: 'ACTIVA', planoNome: 'Mensal', fim };

  await g.aoActualizarSubscricao(ev('u1', viva, { ...viva, estado: 'EXPIRADA', expiradaEm: new Date(AGORA) }));
  await g.aoActualizarSubscricao(ev('u2', viva, { ...viva, estado: 'CANCELADA', motivoFim: 'EQUIPA', canceladaEm: new Date(AGORA) }));
  assert.deepEqual(enviadas.map(n => n.tipo), ['SUBSCRICAO_EXPIRADA', 'SUBSCRICAO_CANCELADA']);
  assert.equal(enviadas[0].chave, String(fim.getTime())); // um aviso por período
  assert.equal(enviadas[0].uid, 'u1');
  assert.equal(enviadas[1].chave, String(AGORA));

  const antes = enviadas.length;
  await g.aoActualizarSubscricao(ev('u3', viva, { ...viva, estado: 'CANCELADA', motivoFim: 'REEMBOLSO', canceladaEm: new Date(AGORA) })); // já tem REEMBOLSO_CONCLUIDO
  await g.aoActualizarSubscricao(ev('u3', viva, { ...viva, fim: new Date(AGORA + 30 * DIA) })); // renovou
  await g.aoActualizarSubscricao(ev('u3', { ...viva, estado: 'EXPIRADA' }, viva)); // reactivada
  await g.aoActualizarSubscricao(ev('u3', { ...viva, estado: 'EXPIRADA' }, { ...viva, estado: 'CANCELADA', motivoFim: 'EQUIPA', canceladaEm: new Date(AGORA) })); // já não era activa
  await g.aoActualizarSubscricao(ev('u3', null, viva));
  await g.aoActualizarSubscricao(ev('u3', viva, null));
  await g.aoActualizarSubscricao(ev('u3', viva, { ...viva, lembreteFim: fim })); // só o marcador do lembrete
  assert.equal(enviadas.length, antes);
});

test('notificações: lembrete de renovação sai uma vez por período e marca a subscrição', async () => {
  const { bd, servico, sub, avancar } = montar();
  comSub(bd, 'ana', { fim: new Date(AGORA + 2 * DIA) });
  comSub(bd, 'longe', { fim: new Date(AGORA + 20 * DIA) });
  const enviadas = [];
  const g = criarGatilhos({ db: bd, notificacoes: { notificar: async n => { enviadas.push(n); return { resultado: 'ENVIADA' }; } }, subscricoes: servico, log });

  assert.deepEqual(await g.enviarAvisosRenovacao(), { subscricoes: 1, avisados: 1 });
  assert.equal(enviadas.length, 1);
  assert.equal(enviadas[0].tipo, 'SUBSCRICAO_A_EXPIRAR');
  assert.equal(enviadas[0].uid, 'ana');
  assert.equal(enviadas[0].chave, String(AGORA + 2 * DIA));
  assert.equal(enviadas[0].dados.fim, M.dataEmLuanda(AGORA + 2 * DIA));
  assert.ok(sub('ana').lembreteFim);

  // Amanhã o job volta a correr: já não avisa a mesma pessoa.
  avancar(DIA);
  assert.deepEqual(await g.enviarAvisosRenovacao(), { subscricoes: 0, avisados: 0 });
  assert.equal(enviadas.length, 1);

  // Sem o serviço (ex.: ambiente de teste sem subscrições) não rebenta.
  assert.deepEqual(await criarGatilhos({ db: bd, notificacoes: {}, log }).enviarAvisosRenovacao(), { avisados: 0 });
});

test('notificações: preferências — avisos da subscrição não se desligam, mas o push respeita o interruptor geral', async () => {
  const bd = criarBd();
  bd.escrever('utilizadores/ana', { nome: 'Ana', preferencias: { notificacoesPush: false, notificarBeneficios: false, notificacoesAmigos: false } });
  const enviadosPush = [];
  const notif = criarServicoNotificacoes({ db: bd, messaging: { sendEachForMulticast: async m => { enviadosPush.push(m); return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 }; } }, agora: () => AGORA, log });
  bd.escrever('utilizadores/ana/dispositivos/d1', { fcmToken: 'tok', pushActivo: true });
  const r = await notif.notificar({ uid: 'ana', tipo: 'SUBSCRICAO_EXPIRADA', chave: 'k1', dados: { planoNome: 'Mensal' } });
  assert.equal(r.resultado, 'ENVIADA'); // a lista in-app mostra
  assert.equal(enviadosPush.length, 0); // mas sem push (interruptor geral desligado)
  const n = bd.listar('utilizadores/ana/notificacoes')[0];
  assert.equal(n.tipo, 'SUBSCRICAO_EXPIRADA');
  assert.equal(n.ecra, 'SUBSCRICAO');
  const repetida = await notif.notificar({ uid: 'ana', tipo: 'SUBSCRICAO_EXPIRADA', chave: 'k1', dados: { planoNome: 'Mensal' } });
  assert.equal(repetida.resultado, 'JA_ENVIADA');
});

test('catálogo: tipos da subscrição abrem o ecrã Subscrição, não se desligam e nunca mostram o motivo interno', () => {
  for (const tipo of ['SUBSCRICAO_A_EXPIRAR', 'SUBSCRICAO_EXPIRADA', 'SUBSCRICAO_CANCELADA']) {
    const def = C.definicaoDe(tipo);
    assert.ok(def, tipo);
    assert.equal(def.ecra, 'SUBSCRICAO');
    assert.equal(def.canal, 'conta');
    assert.equal(def.preferencia, null);
    assert.equal(C.tipoPermitido({ notificacoesPush: false, notificarBeneficios: false }, tipo), true);
    const t = def.texto({ planoNome: 'Mensal', fim: '12/11', motivo: 'FRAUDE-SECRETA', motivoTexto: 'FRAUDE-SECRETA' });
    assert.ok(t.titulo && t.mensagem);
    assert.ok(t.titulo.length <= C.LIMITES.TITULO && t.mensagem.length <= C.LIMITES.MENSAGEM, tipo);
    assert.doesNotMatch(`${t.titulo} ${t.mensagem}`, /FRAUDE-SECRETA/);
  }
  assert.match(C.definicaoDe('SUBSCRICAO_A_EXPIRAR').texto({ planoNome: 'Mensal', fim: '12/11' }).mensagem, /12\/11/);
  assert.ok(Object.values(C.ECRA).includes('SUBSCRICAO'));
  // Um nome de plano gigante não rebenta o limite de texto da notificação.
  const longo = C.definicaoDe('SUBSCRICAO_A_EXPIRAR').texto({ planoNome: 'X'.repeat(500), fim: '12/11' });
  assert.ok(longo.mensagem.length <= C.LIMITES.MENSAGEM);
});

// ============================================================================ anúncios (faixa própria) no back-office
const CONTAS = [
  { uid: 'chefe', email: 'chefe@deeko.ao', customClaims: { admin: true } },
  { uid: 'mod', email: 'mod@deeko.ao', customClaims: { moderador: true } },
  { uid: 'parc', email: 'parc@deeko.ao', customClaims: { parceiros: true } },
];
function montarAdmin() {
  const ctx = preparar({ agoraMs: AGORA });
  const m = new Map(CONTAS.map(c => [c.uid, { emailVerified: true, disabled: false, customClaims: {}, ...c }]));
  const auth = { getUser: async uid => ({ ...m.get(uid) }) };
  let n = 0;
  const servico = criarServicoAdmin({ db: ctx.bd, auth, servicoPontos: ctx.servico, agora: ctx.agora, gerarId: () => `id${String(++n).padStart(8, '0')}`, ambiente: 'deeko-teste' });
  const h = criarHandlersAdmin({ auth, servico, ambiente: 'deeko-teste' });
  const pedido = (uid, data) => ({ auth: uid ? { uid } : null, data });
  return { bd: ctx.bd, h, pedido };
}
const anuncioValido = (extra = {}) => ({ anunciante: 'FitStore', texto: '20% em ténis de corrida', link: 'https://fitstore.example/promo', estado: 'ACTIVO', ordem: 0, ...extra });

test('anúncios: só administradores; validação estrita do texto e do link (https/mailto); auditado', async () => {
  const { bd, h, pedido } = montarAdmin();
  const guardar = (uid, dados, extra = {}) => h.adminGuardarEntidade(pedido(uid, { tipo: 'anuncio', dados, ...extra }));
  assert.equal(await codigo(guardar('mod', anuncioValido())), 'permission-denied');
  assert.equal(await codigo(guardar('parc', anuncioValido())), 'permission-denied');
  assert.equal(await codigo(guardar(null, anuncioValido())), 'unauthenticated');

  for (const mau of [
    { texto: 'ab' }, { texto: 'x'.repeat(81) }, { anunciante: '' }, { link: 'http://inseguro.example' }, { link: 'javascript:alert(1)' },
    { link: 'tel:+244923000000' }, { link: 'mailto:sem-arroba' }, { link: 'https://a b' }, { ordem: 100 }, { estado: 'RASCUNHO' },
    { inicio: '2026-12-01T00:00:00Z', fim: '2026-11-01T00:00:00Z' },
  ]) {
    assert.equal(await codigo(guardar('chefe', anuncioValido(mau))), 'invalid-argument', JSON.stringify(mau));
  }
  assert.equal(bd.listar('anuncios').length, 0);

  const r = await guardar('chefe', anuncioValido({ link: 'mailto:publicidade@deeko.com' }));
  assert.equal(r.resultado, 'CRIADO');
  const guardado = bd.ler(`anuncios/${r.id}`);
  assert.equal(guardado.link, 'mailto:publicidade@deeko.com');
  assert.equal(guardado.estado, 'ACTIVO');
  assert.equal(guardado.inicio, null);
  assert.equal(guardado.fim, null);
  assert.equal((await guardar('chefe', anuncioValido({ link: '' }))).resultado, 'CRIADO'); // sem link: só texto
  assert.equal(bd.listar('anuncios').find(a => a.link == null) !== undefined, true);

  const aud = bd.listar('auditoria');
  assert.ok(aud.some(a => a.accao === 'ANUNCIO_CRIAR' && a.entidadeId === r.id));

  // Editar + eliminar: só depois de desactivar.
  const e = await guardar('chefe', anuncioValido({ texto: 'Novo texto', estado: 'INACTIVO' }), { id: r.id });
  assert.equal(e.resultado, 'ACTUALIZADO');
  assert.equal(bd.ler(`anuncios/${r.id}`).estado, 'INACTIVO');
  const del = await h.adminEliminarEntidade(pedido('chefe', { tipo: 'anuncio', id: r.id, motivo: 'Campanha acabou' }));
  assert.equal(del.resultado, 'ELIMINADO');
  assert.equal(bd.ler(`anuncios/${r.id}`), undefined);
});
