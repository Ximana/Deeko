/**
 * Fase 9 - Matanga e eventos gratuitos (app): conversões, regras de apresentação, validações, deep links e paridade
 * com o servidor (functions/comunidade/modelo.js).
 */
import {
  LIMITES_COMUNIDADE, PAPEL_KAMONE, accaoPrincipalEvento, accaoPrincipalMatanga, accoesSobreKamone, converterEvento, converterKamone, converterMatanga,
  dataHoraParaMs, janelaCheckin, msParaDataHora, normalizarCodigoMatanga, novoIdEvento, novoIdMatanga, ordenarKamones, quandoEmLuanda,
  textoEstadoInscricao, validarFormularioEvento, validarFormularioMatanga, vagasLivres,
} from '../src/utils/comunidade';
import { destinoDe } from '../src/utils/notificacoesLigacao';
import { ROTAS } from '../src/navigation/rotas';

const servidor = require('../../../firebase/functions/comunidade/modelo');
const catalogo = require('../../../firebase/functions/notificacoes/catalogo');

const AGORA = Date.UTC(2026, 10, 4, 12, 0, 0);
const HORA = 3600e3;
const ev = (extra = {}) => converterEvento('u-e1', {
  titulo: 'Corrida', tipo: 'CORRIDA', data: new Date(AGORA + 48 * HORA), local: 'Marginal', capacidade: 10, numInscritos: 3, organizadorId: 'org', organizadorNome: 'Org', estado: 'ACTIVO', ...extra,
});

describe('paridade com o servidor', () => {
  it('limites iguais', () => {
    const L = servidor.LIMITES;
    expect(LIMITES_COMUNIDADE).toMatchObject({
      NOME_MIN: L.NOME_MIN, NOME_MAX: L.NOME_MAX, DESCRICAO_MAX: L.DESCRICAO_MAX, LOCAL_MAX: L.LOCAL_MAX, TITULO_MAX: L.TITULO_MAX,
      EVENTO_DESCRICAO_MAX: L.EVENTO_DESCRICAO_MAX, REGULAMENTO_MAX: L.REGULAMENTO_MAX, CAPACIDADE_MAX: L.CAPACIDADE_MAX,
      CHECKIN_ANTES_MS: L.CHECKIN_ANTES_MS, CHECKIN_DEPOIS_MS: L.CHECKIN_DEPOIS_MS, DURACAO_OMISSAO_MS: L.DURACAO_OMISSAO_MS, RAIO_CHECKIN_METROS: L.RAIO_CHECKIN_METROS,
    });
  });

  it('papéis, códigos e janela de check-in iguais', () => {
    expect(PAPEL_KAMONE).toEqual(servidor.PAPEL);
    ['MAT-7QK2XD', '7qk2xd', 'mat 7qk2xd', 'curto', ''].forEach(c => expect(normalizarCodigoMatanga(c)).toBe(servidor.codigoCanonico(c)));
    const e = ev({ fim: new Date(AGORA + 50 * HORA) });
    expect(janelaCheckin(e)).toEqual(servidor.janelaPresenca({ data: new Date(e.dataMs), fim: new Date(e.fimMs) }));
    expect(janelaCheckin(ev())).toEqual(servidor.janelaPresenca({ data: new Date(ev().dataMs) }));
  });

  it('o id novo começa pelo uid (regras do Storage e do servidor)', () => {
    expect(novoIdMatanga('abc')).toMatch(/^abc-m[a-z0-9]+-[a-z0-9]+$/);
    expect(novoIdEvento('abc')).toMatch(/^abc-e[a-z0-9]+-[a-z0-9]+$/);
    expect(novoIdMatanga('abc')).not.toBe(novoIdMatanga('abc'));
  });
});

describe('Matanga', () => {
  const d = { nome: 'Kero Runners', tipo: 'CICLISMO', descricao: 'x', local: 'Marginal', privada: true, numKamones: 7, numPedidos: 2, donoId: 'ana', estado: 'ACTIVA' };

  it('converte o documento e a relação do utilizador', () => {
    const m = converterMatanga('m1', d, { papel: 'ADMIN' });
    expect(m).toMatchObject({ id: 'm1', nome: 'Kero Runners', membros: 7, numPedidos: 2, privada: true, aMembro: true, papel: 'ADMIN', temConvite: false });
    expect(converterMatanga('m1', d, { convite: { porNome: 'Rui' } })).toMatchObject({ temConvite: true, conviteDe: 'Rui', aMembro: false });
    expect(converterMatanga('m1', { ...d, estado: 'EM_REVISAO' }).emRevisao).toBe(true);
    expect(converterMatanga('m1', null)).toBeNull();
    expect(converterMatanga('m1', {}).membros).toBe(0);
  });

  it('botão principal conforme quem és e o tipo de Matanga', () => {
    const base = converterMatanga('m1', d);
    const aberta = converterMatanga('m1', { ...d, privada: false });
    expect(accaoPrincipalMatanga(aberta)).toBe('ENTRAR');
    expect(accaoPrincipalMatanga(base)).toBe('PEDIR_ENTRADA');
    expect(accaoPrincipalMatanga(converterMatanga('m1', d, { pedido: true }))).toBe('CANCELAR_PEDIDO');
    expect(accaoPrincipalMatanga(converterMatanga('m1', d, { convite: {} }))).toBe('ACEITAR_CONVITE');
    expect(accaoPrincipalMatanga(converterMatanga('m1', d, { papel: 'MEMBRO' }))).toBe('SAIR');
    expect(accaoPrincipalMatanga(converterMatanga('m1', d, { papel: 'ADMIN' }))).toBe('SAIR');
    expect(accaoPrincipalMatanga(converterMatanga('m1', d, { papel: 'DONO' }))).toBe('GERIR');
    expect(accaoPrincipalMatanga(null)).toBeNull();
  });

  it('ordena Kamones: dono, administradores, depois por antiguidade', () => {
    const ks = [['c', 'MEMBRO', 3], ['b', 'ADMIN', 2], ['a', 'DONO', 5], ['d', 'MEMBRO', 1]].map(([id, papel, ms]) => converterKamone(id, { nome: id, papel, desde: new Date(ms) }));
    expect(ordenarKamones(ks).map(k => k.id)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('acções sobre um Kamone seguem as mesmas regras do servidor', () => {
    const k = papel => ({ id: 'x', papel });
    expect(accoesSobreKamone('DONO', k('MEMBRO'), 'eu')).toEqual({ remover: true, promover: true, despromover: false, transferir: true });
    expect(accoesSobreKamone('DONO', k('ADMIN'), 'eu')).toEqual({ remover: true, promover: false, despromover: true, transferir: true });
    expect(accoesSobreKamone('ADMIN', k('MEMBRO'), 'eu')).toEqual({ remover: true, promover: false, despromover: false, transferir: false });
    expect(accoesSobreKamone('ADMIN', k('ADMIN'), 'eu').remover).toBe(false);
    expect(Object.values(accoesSobreKamone('DONO', k('DONO'), 'eu')).some(Boolean)).toBe(false);
    expect(Object.values(accoesSobreKamone('DONO', { id: 'eu', papel: 'MEMBRO' }, 'eu')).some(Boolean)).toBe(false);
    expect(Object.values(accoesSobreKamone('MEMBRO', k('MEMBRO'), 'eu')).some(Boolean)).toBe(false);
  });

  it('valida o formulário', () => {
    expect(validarFormularioMatanga({ nome: '' }).nome).toMatch(/nome/);
    expect(validarFormularioMatanga({ nome: 'ab' }).nome).toMatch(/3 letras/);
    expect(validarFormularioMatanga({ nome: 'x'.repeat(41) }).nome).toMatch(/40/);
    expect(validarFormularioMatanga({ nome: 'Kero', descricao: 'x'.repeat(201) }).descricao).toBeTruthy();
    expect(validarFormularioMatanga({ nome: 'Kero Runners' })).toEqual({});
  });
});

describe('Eventos', () => {
  it('converte o documento (sempre gratuito) e a inscrição', () => {
    const e = ev({ aprovacao: true, matangaId: 'm1', matangaNome: 'Kero', visibilidade: 'KAMONES', latitude: -8.8, longitude: 13.2 });
    expect(e).toMatchObject({ preco: 0, participantes: 3, capacidade: 10, aprovacao: true, visibilidade: 'KAMONES', matangaNome: 'Kero', latitude: -8.8 });
    expect(vagasLivres(e)).toBe(7);
    expect(converterEvento('x', { ...{ capacidade: 5, numInscritos: 9 } }).participantes).toBe(9);
    expect(vagasLivres(converterEvento('x', { capacidade: 5, numInscritos: 9 }))).toBe(0);
    const com = converterEvento('x', { titulo: 't', data: new Date(AGORA), organizadorId: 'org' }, { inscricao: { estado: 'PENDENTE' }, uid: 'eu' });
    expect(com).toMatchObject({ inscrito: true, estadoInscricao: 'PENDENTE', eOrganizador: false });
    expect(converterEvento('x', { organizadorId: 'eu' }, { uid: 'eu' }).eOrganizador).toBe(true);
    expect(converterEvento('x', null)).toBeNull();
  });

  it('botão principal: inscrever, aprovação, cheio, terminado, cancelado, check-in na janela, presença, organizador', () => {
    expect(accaoPrincipalEvento(ev(), AGORA)).toBe('INSCREVER');
    expect(accaoPrincipalEvento(ev({ aprovacao: true }), AGORA)).toBe('PEDIR_INSCRICAO');
    expect(accaoPrincipalEvento(ev({ numInscritos: 10 }), AGORA)).toBe('LISTA_CHEIA');
    expect(accaoPrincipalEvento(ev({ estado: 'CANCELADO' }), AGORA)).toBe('CANCELADO');
    expect(accaoPrincipalEvento(ev({ organizadorId: 'eu' }) && converterEvento('x', { organizadorId: 'eu', data: new Date(AGORA) }, { uid: 'eu' }), AGORA)).toBe('GERIR');
    expect(accaoPrincipalEvento(ev(), AGORA + 48 * HORA + 5 * HORA)).toBe('TERMINADO');
    const insc = (extra, tempo) => accaoPrincipalEvento(converterEvento('x', { titulo: 't', data: new Date(AGORA + 48 * HORA), organizadorId: 'o', capacidade: 5, numInscritos: 1 }, { inscricao: { estado: 'CONFIRMADA', ...extra }, uid: 'eu' }), tempo);
    expect(insc({}, AGORA)).toBe('CANCELAR_INSCRICAO'); // ainda longe
    expect(insc({}, AGORA + 48 * HORA - 30 * 60e3)).toBe('CHECKIN');
    expect(insc({}, AGORA + 48 * HORA + 2 * HORA)).toBe('CHECKIN');
    expect(insc({}, AGORA + 48 * HORA + 7 * HORA)).toBe('CANCELAR_INSCRICAO'); // janela fechou
    expect(insc({ presente: true }, AGORA)).toBe('PRESENCA_CONFIRMADA');
    expect(insc({ estado: 'PENDENTE' }, AGORA)).toBe('AGUARDAR_APROVACAO');
  });

  it('texto do estado da inscrição', () => {
    const e = (inscricao) => converterEvento('x', { titulo: 't', data: new Date(AGORA) }, { inscricao, uid: 'eu' });
    expect(textoEstadoInscricao(e(null))).toBeNull();
    expect(textoEstadoInscricao(e({ estado: 'CONFIRMADA' }))).toBe('Inscrito');
    expect(textoEstadoInscricao(e({ estado: 'PENDENTE' }))).toMatch(/pendente/);
    expect(textoEstadoInscricao(e({ estado: 'CONFIRMADA', presente: true, pontosCreditados: 30 }))).toMatch(/\+30 pontos/);
  });

  it('data e hora em Luanda (UTC+1) ida e volta; datas impossíveis recusadas', () => {
    const ms = dataHoraParaMs('2026-11-11', '07:00');
    expect(ms).toBe(Date.UTC(2026, 10, 11, 6, 0));
    expect(msParaDataHora(ms)).toEqual({ dataTexto: '2026-11-11', horaTexto: '07:00' });
    expect(quandoEmLuanda(ms)).toBe('11/11 às 07:00');
    expect(quandoEmLuanda(ms)).toBe(catalogo.quandoEmLuanda(ms)); // o mesmo texto que o servidor usa nos lembretes
    expect(dataHoraParaMs('2026-02-31', '10:00')).toBeNull();
    expect(dataHoraParaMs('11/11/2026', '10:00')).toBeNull();
    expect(dataHoraParaMs('2026-11-11', '25:00')).toBeNull();
  });

  it('valida o formulário do evento', () => {
    const ok = { titulo: 'Corrida da Marginal', dataTexto: '2026-12-01', horaTexto: '07:00', local: 'Marginal', capacidade: '50' };
    expect(validarFormularioEvento(ok, AGORA)).toEqual({});
    expect(validarFormularioEvento({ ...ok, titulo: '' }, AGORA).titulo).toBeTruthy();
    expect(validarFormularioEvento({ ...ok, dataTexto: '01/12/2026' }, AGORA).dataTexto).toMatch(/AAAA-MM-DD/);
    expect(validarFormularioEvento({ ...ok, dataTexto: '2026-02-31' }, AGORA).dataTexto).toMatch(/válida/);
    expect(validarFormularioEvento({ ...ok, dataTexto: '2026-11-03' }, AGORA).dataTexto).toMatch(/passaram/);
    expect(validarFormularioEvento({ ...ok, horaTexto: '7h' }, AGORA).horaTexto).toBeTruthy();
    expect(validarFormularioEvento({ ...ok, fimTexto: '06:00' }, AGORA).fimTexto).toMatch(/depois do início/);
    expect(validarFormularioEvento({ ...ok, fimTexto: '09:30' }, AGORA)).toEqual({});
    expect(validarFormularioEvento({ ...ok, capacidade: '0' }, AGORA).capacidade).toBeTruthy();
    expect(validarFormularioEvento({ ...ok, capacidade: '1.5' }, AGORA).capacidade).toBeTruthy();
    expect(validarFormularioEvento({ ...ok, capacidade: '100001' }, AGORA).capacidade).toBeTruthy();
    expect(validarFormularioEvento({ ...ok, local: ' ' }, AGORA).local).toBeTruthy();
  });
});

describe('notificações da comunidade: deep links', () => {
  it('abrem o detalhe certo; sem o id caem na lista', () => {
    expect(destinoDe({ ecra: 'DETALHE_CLUBE', params: { matangaId: 'm1' } })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_CLUBE, params: { id: 'm1' } });
    expect(destinoDe({ ecra: 'DETALHE_EVENTO', params: { eventoId: 'e1' } })).toEqual({ tab: ROTAS.TAB_INICIO, ecra: ROTAS.DETALHE_EVENTO, params: { id: 'e1' } });
    expect(destinoDe({ ecra: 'DETALHE_EVENTO', params: {} }).ecra).toBe(ROTAS.NOTIFICACOES);
    expect(destinoDe({ ecra: 'DETALHE_CLUBE', matangaId: 'm9' }).params).toEqual({ id: 'm9' }); // push: params planos
  });
});
