/**
 * Fase 7 - social: conversões puras, fila de publicação e o motor real das publicações (feed paginado,
 * kule optimista com reversão, bloqueados, ocultas, publicar).
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import {
  converterPublicacao, converterComentario, converterPerfilPublico, linhasDeMarcas, formatarMarca, prepararRanking, botaoAmizade,
  mensagemDoErro, haQuanto, RELACAO,
} from '../src/utils/social';
import { criarFilaPublicacao, VALIDADE_PEDIDO_MS } from '../src/services/social/filaPublicacao';

// ------------------------------------------------------------------------------------ conversões
const ts = ms => ({ toMillis: () => ms, toDate: () => new Date(ms) });
const docActividade = (extra = {}) => ({
  autorId: 'ana', autor: { nome: 'Ana', avatarUrl: null }, tipo: 'ACTIVIDADE', texto: 'Boa!', visibilidade: 'PUBLICA', estado: 'ACTIVA',
  actividadeId: 'ana-1', tipoActividade: 'CORRIDA', titulo: 'Corrida da manhã', distanciaKm: 5.02, duracaoSeg: 1800, calorias: 300, pontosGanhos: 120,
  polilinha: [-8838000, 13234000, -8837000, 13235000], midia: [{ tipo: 'imagem', url: 'https://x/y.jpg', largura: 10, altura: 20 }],
  numKule: 3, numDicas: 2, criadoEm: ts(Date.UTC(2026, 10, 4, 12)), ...extra,
});

describe('converterPublicacao', () => {
  it('actividade: título em destaque, ritmo calculado, percurso descodificado, contadores', () => {
    const p = converterPublicacao('ana-1', docActividade(), 'rui');
    expect(p.desafioTitulo).toBe('Corrida da manhã');
    expect(p.descricao).toBe('Boa!');
    expect(p.ritmo).toBe('5:59');
    expect(p.percurso).toEqual([{ latitude: -8.838, longitude: 13.234 }, { latitude: -8.837, longitude: 13.235 }]);
    expect([p.kule, p.dicas, p.propria]).toEqual([3, 2, false]);
    expect(p.midia[0]).toMatchObject({ tipo: 'imagem', uri: 'https://x/y.jpg' });
    expect(p.data).toBe('2026-11-04T12:00:00.000Z');
  });

  it('dica não tem números de actividade; a própria é marcada', () => {
    const p = converterPublicacao('x', { autorId: 'ana', tipo: 'DICA', texto: 'Hidrata-te', estado: 'ACTIVA', criadoEm: ts(1) }, 'ana');
    expect(p.propria).toBe(true);
    expect(p.distanciaKm).toBeNull();
    expect(p.percurso).toEqual([]);
    expect(p.ritmo).toBeNull();
  });

  it('esconde o que não está activa (excepto ao autor) e lixo', () => {
    expect(converterPublicacao('x', docActividade({ estado: 'EM_REVISAO' }), 'rui')).toBeNull();
    expect(converterPublicacao('x', docActividade({ estado: 'EM_REVISAO' }), 'ana')).not.toBeNull();
    expect(converterPublicacao('x', null)).toBeNull();
    expect(converterPublicacao('x', { tipo: 'DICA' })).toBeNull();
  });

  it('comentário e perfil público', () => {
    expect(converterComentario('c1', { autorId: 'rui', autor: { nome: 'Rui' }, texto: 'ok', criadoEm: ts(5) })).toMatchObject({ id: 'c1', texto: 'ok', utilizador: { id: 'rui', nome: 'Rui' } });
    expect(converterComentario('c1', { autorId: 'rui' })).toBeNull();
    const perfil = converterPerfilPublico('ana', { nome: 'Ana', perfilPublico: false, numAmigos: 4, estatisticas: { kmTotais: 12.5, totalActividades: 3 }, marcas: { 5: { segundos: 1500 } } });
    expect(perfil).toMatchObject({ id: 'ana', perfilPublico: false, numAmigos: 4, numSeguidores: 0 });
    expect(perfil.estatisticas.kmTotais).toBe(12.5);
    expect(converterPerfilPublico('x', null)).toBeNull();
  });
});

describe('marcas, ranking e botões', () => {
  it('marcas só com as distâncias existentes e formatação h:mm:ss', () => {
    expect(linhasDeMarcas({ 1: { segundos: 280 }, 10: { segundos: 3300, actividadeId: 'a' } }).map(m => [m.chave, m.segundos])).toEqual([['1', 280], ['10', 3300]]);
    expect(formatarMarca(280)).toBe('4:40');
    expect(formatarMarca(3725)).toBe('1:02:05');
  });

  it('prepararRanking: tira bloqueados, usa a posição do top ou a do documento do período actual', () => {
    const ranking = { inicio: ts(1000), actualizadoEm: ts(5000), total: 120, top: [{ uid: 'a', posicao: 1, pontos: 90, nome: 'A' }, { uid: 'b', posicao: 2, pontos: 80, nome: 'B' }, { uid: 'me', posicao: 3, pontos: 70, nome: 'Eu' }] };
    const r1 = prepararRanking({ ranking, minhaPosicao: null, uid: 'me', bloqueados: new Set(['b']) });
    expect(r1.lista.map(e => e.uid)).toEqual(['a', 'me']);
    expect(r1.eu).toEqual({ posicao: 3, pontos: 70, noTop: true });
    const r2 = prepararRanking({ ranking, minhaPosicao: { posicao: 57, pontos: 12, ciclo: ts(1000) }, uid: 'outro' });
    expect(r2.eu).toEqual({ posicao: 57, pontos: 12, noTop: false });
    // posição de um período anterior não vale
    expect(prepararRanking({ ranking, minhaPosicao: { posicao: 9, pontos: 1, ciclo: ts(1) }, uid: 'outro' }).eu).toBeNull();
    expect(prepararRanking({ ranking: null, minhaPosicao: null, uid: 'x' })).toMatchObject({ lista: [], eu: null });
  });

  it('botaoAmizade por relação, erros e tempo relativo', () => {
    expect(botaoAmizade(RELACAO.NENHUMA).acao).toBe('ENVIAR');
    expect(botaoAmizade(RELACAO.PEDIDO_ENVIADO).acao).toBe('CANCELAR');
    expect(botaoAmizade(RELACAO.PEDIDO_RECEBIDO).acao).toBe('ACEITAR');
    expect(botaoAmizade(RELACAO.AMIGO).acao).toBe('REMOVER');
    expect(mensagemDoErro({ code: 'app/servidor', message: 'Já tens o máximo.' })).toBe('Já tens o máximo.');
    expect(mensagemDoErro({ code: 'functions/unavailable' })).toMatch(/Sem ligação/);
    expect(mensagemDoErro(new Error('x'), 'Falhou')).toBe('Falhou');
    expect(haQuanto(1000, 1000 + 5 * 60000)).toBe('há 5 min');
  });
});

// ------------------------------------------------------------------------------ fila de publicação
function armazemFalso() {
  const m = new Map();
  return { getItem: async k => m.get(k) ?? null, setItem: async (k, v) => { m.set(k, v); }, m };
}
const erroServidor = (mensagem, detalhes = null, code = 'app/servidor') => Object.assign(new Error(mensagem), { code, detalhes, originalCode: 'functions/failed-precondition' });

describe('fila de publicação', () => {
  it('publica quando o servidor já validou; sai da fila', async () => {
    const servico = { enviarMidiaPublicacao: jest.fn(async () => [{ url: 'u' }]), publicarActividadeNoFeed: jest.fn(async () => ({ resultado: 'PUBLICADA' })) };
    const fila = criarFilaPublicacao({ armazem: armazemFalso(), servico });
    await fila.pedir('u1', { actividadeId: 'u1-a', texto: 'x', visibilidade: 'PUBLICA', midia: [{ uri: 'file://1', tipo: 'imagem' }] });
    const r = await fila.processar('u1');
    expect(r).toEqual({ publicadas: ['u1-a'], descartadas: [], pendentes: 0 });
    expect(servico.publicarActividadeNoFeed).toHaveBeenCalledWith({ actividadeId: 'u1-a', texto: 'x', visibilidade: 'PUBLICA', midia: [{ url: 'u' }], detalhes: null });
    expect((await fila.pendentes('u1')).length).toBe(0);
  });

  it('EM_VALIDACAO, "ainda não chegou" e falhas de rede ficam; a média só se envia UMA vez', async () => {
    const publicar = jest.fn()
      .mockRejectedValueOnce(erroServidor('A actividade ainda está a ser validada.', { codigo: 'EM_VALIDACAO' }))
      .mockRejectedValueOnce(erroServidor('A actividade ainda não chegou ao servidor.'))
      .mockRejectedValueOnce(Object.assign(new Error('rede'), { code: 'functions/unavailable' }))
      .mockResolvedValue({ resultado: 'PUBLICADA' });
    const servico = { enviarMidiaPublicacao: jest.fn(async () => [{ url: 'u' }]), publicarActividadeNoFeed: publicar };
    const fila = criarFilaPublicacao({ armazem: armazemFalso(), servico });
    await fila.pedir('u1', { actividadeId: 'u1-a', midia: [{ uri: 'f', tipo: 'imagem' }] });
    for (let i = 0; i < 3; i += 1) expect((await fila.processar('u1')).pendentes).toBe(1);
    expect((await fila.processar('u1')).publicadas).toEqual(['u1-a']);
    expect(servico.enviarMidiaPublicacao).toHaveBeenCalledTimes(1);
  });

  it('descarta o que o servidor recusa de vez e o que passou o prazo; as contas não se misturam', async () => {
    let agora = 1_000_000;
    const servico = { enviarMidiaPublicacao: jest.fn(), publicarActividadeNoFeed: jest.fn().mockRejectedValue(erroServidor('Esta actividade não pode ser publicada.', { codigo: 'NAO_PUBLICAVEL' })) };
    const fila = criarFilaPublicacao({ armazem: armazemFalso(), servico, agora: () => agora });
    await fila.pedir('u1', { actividadeId: 'u1-a' });
    await fila.pedir('u2', { actividadeId: 'u2-a' });
    const r = await fila.processar('u1');
    expect(r.descartadas).toEqual([{ actividadeId: 'u1-a', motivo: 'Esta actividade não pode ser publicada.' }]);
    expect((await fila.pendentes('u2')).length).toBe(1);
    agora += VALIDADE_PEDIDO_MS + 1;
    expect((await fila.processar('u2')).descartadas[0].motivo).toMatch(/prazo/);
  });

  it('pedir duas vezes a mesma actividade não duplica; não corre em paralelo', async () => {
    let resolver;
    const servico = { enviarMidiaPublicacao: jest.fn(), publicarActividadeNoFeed: jest.fn(() => new Promise(r => { resolver = r; })) };
    const fila = criarFilaPublicacao({ armazem: armazemFalso(), servico });
    await fila.pedir('u1', { actividadeId: 'u1-a', texto: 'a' });
    await fila.pedir('u1', { actividadeId: 'u1-a', texto: 'b' });
    expect((await fila.pendentes('u1')).length).toBe(1);
    const primeira = fila.processar('u1');
    await Promise.resolve();
    const segunda = await fila.processar('u1'); // já a correr: não repete
    expect(segunda.publicadas).toEqual([]);
    resolver({});
    expect((await primeira).publicadas).toEqual(['u1-a']);
    expect(servico.publicarActividadeNoFeed).toHaveBeenCalledTimes(1);
  });
});

// ----------------------------------------------------------------------- motor real das publicações
const mockSocial = {
  carregarFeed: jest.fn(), obterPublicacao: jest.fn(), darKule: jest.fn(), tirarKule: jest.fn(), guardarPublicacao: jest.fn(), desguardarPublicacao: jest.fn(),
  ocultarPublicacao: jest.fn(), listarOcultas: jest.fn(), listarBloqueados: jest.fn(), listarComentarios: jest.fn(), enviarComentario: jest.fn(),
  eliminarComentario: jest.fn(), eliminarPublicacao: jest.fn(), partilharNoFeed: jest.fn(), publicarDicaNoFeed: jest.fn(), publicarActividadeNoFeed: jest.fn(),
  enviarMidiaPublicacao: jest.fn(), novoIdPublicacao: jest.fn(() => 'u1-novo'), denunciar: jest.fn(),
};
jest.mock('../src/services/firebase/social', () => mockSocial);
jest.mock('../src/services/actividades/sincronizacao', () => ({ observarFila: () => () => {} }));
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ utilizador: { id: 'u1', nome: 'Eu', avatarUrl: null }, eDemo: false }),
}));

const MotorReal = require('../src/context/publicacoes/MotorReal').default;
const { usePublicacoes } = require('../src/context/publicacoes/contexto');

const pub = (id, autor = 'ana', extra = {}) => ({
  publicacao: { id, propria: autor === 'u1', utilizador: { id: autor, nome: autor }, data: '2026-11-04T10:00:00.000Z', tipoPublicacao: 'DICA', descricao: id, kule: 1, dicas: 0, midia: [], percurso: [], estado: 'ACTIVA', visibilidade: 'AMIGOS', ...extra },
  gostou: false, guardada: false,
});

let ctx;
const Sonda = () => { ctx = usePublicacoes(); return null; };
const montar = async () => {
  let r;
  await act(async () => { r = renderer.create(<MotorReal><Sonda /></MotorReal>); });
  await act(async () => { await Promise.resolve(); });
  return r;
};
const ids = () => ctx.feed.map(p => p.id);

beforeEach(() => {
  jest.clearAllMocks();
  require('@react-native-async-storage/async-storage').clear();
  mockSocial.listarBloqueados.mockResolvedValue([]);
  mockSocial.listarOcultas.mockResolvedValue(new Set());
  mockSocial.carregarFeed.mockResolvedValue({ itens: [pub('p1'), pub('p2', 'rui')], cursor: 'c1', fim: false });
});

describe('motor real das publicações', () => {
  it('carrega a 1.ª página do feed e pagina com o cursor, sem repetir', async () => {
    const r = await montar();
    expect(ids()).toEqual(['p1', 'p2']);
    expect(ctx.temMaisFeed).toBe(true);
    mockSocial.carregarFeed.mockResolvedValueOnce({ itens: [pub('p2', 'rui'), pub('p3')], cursor: 'c2', fim: true });
    await act(async () => { ctx.carregarMaisFeed(); });
    expect(mockSocial.carregarFeed).toHaveBeenLastCalledWith('u1', { cursor: 'c1', tamanho: 15 });
    expect(ids()).toEqual(['p1', 'p2', 'p3']);
    expect(ctx.temMaisFeed).toBe(false);
    r.unmount();
  });

  it('kule é optimista, ajusta o contador e reverte se o servidor recusar', async () => {
    const r = await montar();
    mockSocial.darKule.mockResolvedValueOnce();
    await act(async () => { await ctx.alternarGosto('p1'); });
    expect(ctx.gostadas.has('p1')).toBe(true);
    expect(ctx.feed[0].kule).toBe(2);
    mockSocial.tirarKule.mockRejectedValueOnce(new Error('negado'));
    await act(async () => { await ctx.alternarGosto('p1'); });
    expect(ctx.gostadas.has('p1')).toBe(true); // reverteu: continua com kule
    expect(ctx.feed[0].kule).toBe(2);
    r.unmount();
  });

  it('bloqueados e ocultas saem do feed; uma partilha desaparece se a original sair', async () => {
    mockSocial.listarBloqueados.mockResolvedValue([{ uid: 'rui' }]);
    mockSocial.listarOcultas.mockResolvedValue(new Set(['p3']));
    mockSocial.carregarFeed.mockResolvedValue({
      itens: [pub('p1'), pub('p2', 'rui'), pub('p3'), pub('s1', 'ana', { tipoPublicacao: 'PARTILHA', originalId: 'p4', descricao: 'olha' })],
      cursor: null, fim: true,
    });
    mockSocial.obterPublicacao.mockResolvedValue(pub('p4', 'eva'));
    const r = await montar();
    expect(ids()).toEqual(['p1', 's1']);
    expect(ctx.feed[1].partilhaDe.id).toBe('p4');
    await act(async () => { ctx.registarBloqueio('eva'); });
    expect(ids()).toEqual(['p1']);
    r.unmount();
  });

  it('ocultar persiste e tira da vista; eliminar apaga e reverte se falhar', async () => {
    const r = await montar();
    mockSocial.ocultarPublicacao.mockResolvedValue();
    await act(async () => { await ctx.ocultar('p2'); });
    expect(mockSocial.ocultarPublicacao).toHaveBeenCalledWith('u1', 'p2');
    expect(ids()).toEqual(['p1']);
    mockSocial.eliminarPublicacao.mockRejectedValueOnce(new Error('x'));
    await act(async () => { await ctx.eliminar('p1'); });
    expect(ids()).toEqual(['p1']);
    mockSocial.eliminarPublicacao.mockResolvedValueOnce();
    await act(async () => { await ctx.eliminar('p1'); });
    expect(ids()).toEqual([]);
    r.unmount();
  });

  it('publicar uma dica envia a média, chama a Function e põe-na no topo; se falhar, lança', async () => {
    const r = await montar();
    mockSocial.enviarMidiaPublicacao.mockResolvedValue([{ tipo: 'imagem', url: 'https://x' }]);
    mockSocial.publicarDicaNoFeed.mockResolvedValue({ resultado: 'PUBLICADA', id: 'u1-novo' });
    mockSocial.obterPublicacao.mockResolvedValue(pub('u1-novo', 'u1'));
    await act(async () => { await ctx.publicarDica('Olá', [{ uri: 'f', tipo: 'imagem' }], 'PUBLICA'); });
    expect(mockSocial.enviarMidiaPublicacao).toHaveBeenCalledWith('u1-novo', [{ uri: 'f', tipo: 'imagem' }]);
    expect(mockSocial.publicarDicaNoFeed).toHaveBeenCalledWith({ id: 'u1-novo', texto: 'Olá', visibilidade: 'PUBLICA', midia: [{ tipo: 'imagem', url: 'https://x' }] });
    expect(ids()[0]).toBe('u1-novo');
    mockSocial.publicarDicaNoFeed.mockRejectedValueOnce(new Error('sem rede'));
    await expect(act(async () => { await ctx.publicarDica('x', [], 'AMIGOS'); })).rejects.toThrow('sem rede');
    r.unmount();
  });

  it('dicas: carrega por páginas (mais antigas primeiro no ecrã), envia e elimina', async () => {
    const r = await montar();
    mockSocial.listarComentarios.mockResolvedValueOnce({ itens: [{ id: 'c2', texto: 'b', utilizador: { id: 'a' } }, { id: 'c1', texto: 'a', utilizador: { id: 'a' } }], cursor: 'k', fim: false });
    await act(async () => { await ctx.abrirComentarios('p1'); });
    expect(ctx.comentariosDe('p1').itens.map(c => c.id)).toEqual(['c1', 'c2']);
    expect(ctx.comentariosDe('p1').temMais).toBe(true);
    mockSocial.listarComentarios.mockResolvedValueOnce({ itens: [{ id: 'c0', texto: 'z', utilizador: { id: 'a' } }], cursor: 'k2', fim: true });
    await act(async () => { await ctx.carregarMaisComentarios('p1'); });
    expect(ctx.comentariosDe('p1').itens.map(c => c.id)).toEqual(['c0', 'c1', 'c2']);
    mockSocial.enviarComentario.mockResolvedValueOnce({ id: 'c3', texto: 'nova', utilizador: { id: 'u1' } });
    await act(async () => { await ctx.enviarDica('p1', 'nova'); });
    expect(ctx.comentariosDe('p1').itens.map(c => c.id)).toEqual(['c0', 'c1', 'c2', 'c3']);
    expect(ctx.feed[0].dicas).toBe(1);
    mockSocial.eliminarComentario.mockResolvedValueOnce();
    await act(async () => { await ctx.eliminarComentario('p1', { id: 'c3' }); });
    expect(ctx.comentariosDe('p1').itens.map(c => c.id)).toEqual(['c0', 'c1', 'c2']);
    expect(ctx.feed[0].dicas).toBe(0);
    r.unmount();
  });

  it('denunciar uma publicação oculta-a para quem denunciou', async () => {
    const r = await montar();
    mockSocial.denunciar.mockResolvedValue({ resultado: 'DENUNCIADO' });
    mockSocial.ocultarPublicacao.mockResolvedValue();
    await act(async () => { await ctx.denunciarPublicacao(ctx.feed[1], 'SPAM', null); });
    expect(mockSocial.denunciar).toHaveBeenCalledWith({ alvoTipo: 'PUBLICACAO', alvoId: 'p2', motivo: 'SPAM', detalhe: null });
    expect(ids()).toEqual(['p1']);
    r.unmount();
  });

  it('actividade concluída: fica na fila e publica quando o servidor deixa; só se for válida', async () => {
    const r = await montar();
    expect(await ctx.publicarActividade({ id: 'u1-a', valida: false })).toBeNull();
    mockSocial.publicarActividadeNoFeed.mockResolvedValue({ resultado: 'PUBLICADA' });
    mockSocial.obterPublicacao.mockResolvedValue(pub('u1-a', 'u1', { tipoPublicacao: 'ACTIVIDADE' }));
    await act(async () => { await ctx.publicarActividade({ id: 'u1-a', valida: true }, { visibilidade: 'PUBLICA', texto: 'boa' }); });
    expect(mockSocial.publicarActividadeNoFeed).toHaveBeenCalledWith({ actividadeId: 'u1-a', texto: 'boa', visibilidade: 'PUBLICA', midia: [], detalhes: null });
    expect(ids()[0]).toBe('u1-a');
    r.unmount();
  });
});
