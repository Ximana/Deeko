/** Fase 7 - os ecrãs sociais com o servidor simulado: renderizam, mostram o que vem do servidor e agem. */
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { ProvedorTema } from '../src/context/ContextoTema';

jest.mock('../src/components/MapaPercurso', () => () => null); // mapas nativos
jest.mock('../src/components/MidiaPublicacao', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mockSocial = {
  listarAmigos: jest.fn(), obterPerfilPublico: jest.fn(), obterRelacao: jest.fn(), publicacoesDe: jest.fn(), listarPedidosRecebidos: jest.fn(), listarPedidosEnviados: jest.fn(),
  aceitarPedidoAmizade: jest.fn(), recusarPedidoAmizade: jest.fn(), cancelarPedidoAmizade: jest.fn(), enviarPedidoAmizade: jest.fn(), removerAmigo: jest.fn(),
  seguirUtilizador: jest.fn(), deixarDeSeguirUtilizador: jest.fn(), bloquearUtilizador: jest.fn(), desbloquearUtilizador: jest.fn(), denunciar: jest.fn(),
  procurarPessoas: jest.fn(), obterRanking: jest.fn(), obterMinhaPosicao: jest.fn(), listarBloqueados: jest.fn(),
};
jest.mock('../src/services/firebase/social', () => mockSocial);
const mockPub = { bloqueados: new Set(), registarBloqueio: jest.fn(), registarDesbloqueio: jest.fn() };
jest.mock('../src/context/ContextoPublicacoes', () => ({ usePublicacoes: () => mockPub }));
let mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
jest.mock('../src/context/ContextoAutenticacao', () => ({ useAutenticacao: () => mockAuth }));

const EcraListaAmigos = require('../src/screens/Explorar/EcraListaAmigos').default;
const EcraPedidosAmizade = require('../src/screens/Explorar/EcraPedidosAmizade').default;
const EcraEncontrarPessoas = require('../src/screens/Explorar/EcraEncontrarPessoas').default;
const EcraRanking = require('../src/screens/Explorar/EcraRanking').default;
const PerfilUtilizadorReal = require('../src/screens/Explorar/PerfilUtilizadorReal').default;

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });
const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join('|');
const montar = async (Ecra, props = {}) => {
  let r;
  await act(async () => { r = renderer.create(<ProvedorTema><Ecra navigation={props.navigation ?? nav()} route={{ params: props.params ?? {} }} {...props.extra} /></ProvedorTema>); });
  await act(async () => { await Promise.resolve(); });
  return r;
};
const premir = async (r, texto) => {
  const todos = r.root.findAll(n => typeof n.props.onPress === 'function' && folhas(n).join('').includes(texto));
  const alvo = todos[todos.length - 1]; // o mais interior (o botão, não a linha que o contém)
  if (!alvo) throw new Error(`Sem botão com "${texto}" em: ${textos(r)}`);
  await act(async () => { await alvo.props.onPress(); });
};
const perfil = (id, extra = {}) => ({ id, nome: `Nome ${id}`, avatarUrl: null, cidade: 'Luanda', perfilPublico: true, numAmigos: 2, numSeguidores: 1, numASeguir: 3, numPublicacoes: 0, estatisticas: { kmTotais: 60, totalActividades: 5, tempoActivoSeg: 7200, ritmoMedioSegKm: 330, diasConsistentesSeguidos: 2, desafiosConcluidos: 1 }, marcas: { 5: { segundos: 1500 } }, ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: {} }, eDemo: false };
  mockPub.bloqueados = new Set();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('amigos e pedidos', () => {
  it('lista os amigos do servidor com o nível calculado', async () => {
    mockSocial.obterPerfilPublico.mockResolvedValue(perfil('eu', { numAmigos: 2 }));
    mockSocial.listarAmigos.mockResolvedValue({ itens: [perfil('ana'), perfil('rui', { estatisticas: { ...perfil('x').estatisticas, kmTotais: 10 } })], cursor: null, fim: true });
    const r = await montar(EcraListaAmigos);
    expect(textos(r)).toContain('Nome ana');
    expect(textos(r)).toContain('Nome rui');
    expect(textos(r)).toContain('Kota'); // 60 km
    expect(textos(r)).toContain('Monami'); // 10 km
    expect(mockSocial.listarAmigos).toHaveBeenCalledWith('eu', expect.objectContaining({ tamanho: 30 }));
    r.unmount();
  });

  it('sem amigos mostra o convite para procurar pessoas', async () => {
    mockSocial.obterPerfilPublico.mockResolvedValue(perfil('eu', { numAmigos: 0 }));
    mockSocial.listarAmigos.mockResolvedValue({ itens: [], cursor: null, fim: true });
    const r = await montar(EcraListaAmigos);
    expect(textos(r)).toContain('Ainda sem amigos');
    expect(textos(r)).toContain('Encontrar pessoas');
    r.unmount();
  });

  it('aceitar um pedido chama o servidor e tira-o da lista', async () => {
    mockSocial.listarPedidosRecebidos.mockResolvedValue([{ id: 'ana_eu', de: 'ana', para: 'eu', deNome: 'Ana Lopes', deAvatarUrl: null }]);
    mockSocial.listarPedidosEnviados.mockResolvedValue([]);
    mockSocial.aceitarPedidoAmizade.mockResolvedValue({ resultado: 'ACEITE' });
    const r = await montar(EcraPedidosAmizade);
    expect(textos(r)).toContain('Ana Lopes');
    await premir(r, 'Aceitar');
    expect(mockSocial.aceitarPedidoAmizade).toHaveBeenCalledWith('ana');
    expect(textos(r)).not.toContain('Ana Lopes');
    expect(textos(r)).toContain('Sem pedidos pendentes');
    r.unmount();
  });

  it('um erro do servidor ao aceitar mostra a mensagem e mantém o pedido', async () => {
    mockSocial.listarPedidosRecebidos.mockResolvedValue([{ id: 'ana_eu', de: 'ana', para: 'eu', deNome: 'Ana Lopes' }]);
    mockSocial.listarPedidosEnviados.mockResolvedValue([]);
    mockSocial.aceitarPedidoAmizade.mockRejectedValue(Object.assign(new Error('Já tens o máximo de 500 amigos.'), { code: 'app/servidor' }));
    const r = await montar(EcraPedidosAmizade);
    await premir(r, 'Aceitar');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível concluir', 'Já tens o máximo de 500 amigos.');
    expect(textos(r)).toContain('Ana Lopes');
    r.unmount();
  });
});

describe('encontrar pessoas', () => {
  it('pesquisa depois de 3 letras e pede amizade a partir do resultado', async () => {
    jest.useFakeTimers();
    mockSocial.procurarPessoas.mockResolvedValue([{ uid: 'ana', nome: 'Ana Lopes', avatarUrl: null, cidade: 'Luanda', relacao: 'NENHUMA' }]);
    mockSocial.enviarPedidoAmizade.mockResolvedValue({ resultado: 'ENVIADO' });
    const r = await montar(EcraEncontrarPessoas);
    const campo = r.root.findAll(n => n.props.placeholder === 'Nome da pessoa' && typeof n.props.onChangeText === 'function')[0];
    await act(async () => { campo.props.onChangeText('an'); });
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(mockSocial.procurarPessoas).not.toHaveBeenCalled();
    await act(async () => { campo.props.onChangeText('ana'); });
    await act(async () => { jest.advanceTimersByTime(500); });
    await act(async () => { await Promise.resolve(); });
    expect(mockSocial.procurarPessoas).toHaveBeenCalledWith('ana');
    expect(textos(r)).toContain('Ana Lopes');
    await premir(r, 'Adicionar');
    expect(mockSocial.enviarPedidoAmizade).toHaveBeenCalledWith('ana');
    expect(textos(r)).toContain('Pedido enviado');
    r.unmount();
    jest.useRealTimers();
  });
});

describe('ranking', () => {
  const ts = ms => ({ toMillis: () => ms });
  it('mostra o top do servidor sem bloqueados e a minha posição fora do top', async () => {
    mockPub.bloqueados = new Set(['b']);
    mockSocial.obterRanking.mockResolvedValue({
      inicio: ts(1000), actualizadoEm: ts(Date.now()), total: 300,
      top: [{ uid: 'a', posicao: 1, pontos: 900, nome: 'Ana A' }, { uid: 'b', posicao: 2, pontos: 800, nome: 'Bloq B' }, { uid: 'c', posicao: 3, pontos: 700, nome: 'Cris C' }, { uid: 'd', posicao: 4, pontos: 600, nome: 'Dan D' }],
    });
    mockSocial.obterMinhaPosicao.mockResolvedValue({ posicao: 57, pontos: 123, ciclo: ts(1000) });
    const r = await montar(EcraRanking);
    const t = textos(r);
    expect(t).toContain('Ana');
    expect(t).not.toContain('Bloq');
    expect(t).toContain('A tua posição|57|.º');
    expect(t).toContain('123');
    expect(mockSocial.obterRanking).toHaveBeenCalledWith('semanal');
    await premir(r, 'Mês');
    expect(mockSocial.obterRanking).toHaveBeenCalledWith('mensal');
    r.unmount();
  });

  it('perfil privado: avisa que está fora do ranking', async () => {
    mockAuth = { utilizador: { id: 'eu', nome: 'Eu', preferencias: { perfilPublico: false } }, eDemo: false };
    mockSocial.obterRanking.mockResolvedValue({ inicio: ts(1), total: 1, top: [{ uid: 'a', posicao: 1, pontos: 9, nome: 'Ana' }] });
    mockSocial.obterMinhaPosicao.mockResolvedValue(null);
    const r = await montar(EcraRanking);
    expect(textos(r)).toContain('não apareces no ranking');
    r.unmount();
  });
});

describe('perfil de outra pessoa', () => {
  it('bloqueado ou inexistente: perfil indisponível', async () => {
    mockSocial.obterPerfilPublico.mockResolvedValue(null);
    mockSocial.obterRelacao.mockResolvedValue({ relacao: 'NENHUMA', segue: false, bloqueei: false });
    const r = await montar(PerfilUtilizadorReal, { extra: { uidPerfil: 'mau' } });
    expect(textos(r)).toContain('Perfil indisponível');
    r.unmount();
  });

  it('amigo: vê estatísticas e pode remover; não amigo e privado: só nome e foto', async () => {
    mockSocial.obterPerfilPublico.mockResolvedValue(perfil('ana'));
    mockSocial.obterRelacao.mockResolvedValue({ relacao: 'AMIGO', segue: false, bloqueei: false });
    mockSocial.publicacoesDe.mockResolvedValue({ itens: [], cursor: null, fim: true });
    let r = await montar(PerfilUtilizadorReal, { extra: { uidPerfil: 'ana' } });
    expect(textos(r)).toContain('Nome ana');
    expect(textos(r)).toContain('Amigos');
    expect(mockSocial.publicacoesDe).toHaveBeenCalledWith('ana', 'eu', expect.objectContaining({ apenasPublicas: false }));
    r.unmount();

    mockSocial.obterPerfilPublico.mockResolvedValue(perfil('ana', { perfilPublico: false }));
    mockSocial.obterRelacao.mockResolvedValue({ relacao: 'NENHUMA', segue: false, bloqueei: false });
    mockSocial.publicacoesDe.mockClear();
    r = await montar(PerfilUtilizadorReal, { extra: { uidPerfil: 'ana' } });
    expect(textos(r)).toContain('Este perfil é privado');
    expect(mockSocial.publicacoesDe).not.toHaveBeenCalled();
    r.unmount();
  });

  it('não amigo de perfil público: só pede as publicações PUBLICAS e envia o pedido de amizade', async () => {
    mockSocial.obterPerfilPublico.mockResolvedValue(perfil('ana'));
    mockSocial.obterRelacao.mockResolvedValue({ relacao: 'NENHUMA', segue: false, bloqueei: false });
    mockSocial.publicacoesDe.mockResolvedValue({ itens: [], cursor: null, fim: true });
    mockSocial.enviarPedidoAmizade.mockResolvedValue({ resultado: 'ENVIADO' });
    const r = await montar(PerfilUtilizadorReal, { extra: { uidPerfil: 'ana' } });
    expect(mockSocial.publicacoesDe).toHaveBeenCalledWith('ana', 'eu', expect.objectContaining({ apenasPublicas: true }));
    await premir(r, 'Adicionar');
    expect(mockSocial.enviarPedidoAmizade).toHaveBeenCalledWith('ana');
    r.unmount();
  });
});

describe('cartão, denúncia, guardadas e bloqueados', () => {
  const { CartaoPublicacao, FolhaDenunciar } = require('../src/components');
  const EcraBloqueados = require('../src/screens/Perfil/EcraBloqueados').default;
  const publicacao = {
    id: 'p1', utilizador: { id: 'ana', nome: 'Ana Lopes', avatarUrl: null }, data: '2026-11-04T10:00:00.000Z', descricao: 'Hidrata-te', midia: [], percurso: [], kule: 2, dicas: 1,
  };

  it('o cartão abre a folha de denúncia e só envia com um motivo (e o detalhe se for "Outro")', async () => {
    const enviar = jest.fn().mockResolvedValue();
    const r = await montar(CartaoPublicacao, { extra: { publicacao, ePropria: false, denunciar: { enviar }, onOcultar: jest.fn(), onGuardar: jest.fn(), onGostar: jest.fn(), onEnviarComentario: jest.fn() } });
    // abre o menu "três pontos" e escolhe Denunciar
    const maisOpcoes = r.root.findAll(n => n.props.accessibilityLabel === 'Mais opções' && typeof n.props.onPress === 'function')[0];
    await act(async () => { maisOpcoes.props.onPress(); });
    await premir(r, 'Denunciar');
    await act(async () => { await new Promise(res => setTimeout(res, 300)); }); // o menu espera 250 ms antes de agir
    expect(textos(r)).toContain('Denunciar publicação');
    expect(textos(r)).toContain('Spam ou publicidade');
    // sem motivo o botão não envia
    await premir(r, 'Enviar denúncia');
    expect(enviar).not.toHaveBeenCalled();
    await premir(r, 'Outro motivo');
    await premir(r, 'Enviar denúncia');
    expect(enviar).not.toHaveBeenCalled(); // "Outro" exige descrição
    const campo = r.root.findAll(n => n.props.accessibilityLabel === 'Detalhe da denúncia' && typeof n.props.onChangeText === 'function')[0];
    await act(async () => { campo.props.onChangeText('Perfil falso a fazer-se passar por mim'); });
    await premir(r, 'Enviar denúncia');
    expect(enviar).toHaveBeenCalledWith('OUTRO', 'Perfil falso a fazer-se passar por mim');
    r.unmount();
  });

  it('se a denúncia falhar a folha mantém-se e explica', async () => {
    const enviar = jest.fn().mockRejectedValue(Object.assign(new Error('Esta publicação não está disponível.'), { code: 'app/servidor' }));
    const fechar = jest.fn();
    const r = await montar(FolhaDenunciar, { extra: { visivel: true, onFechar: fechar, onEnviar: enviar } });
    await premir(r, 'Spam ou publicidade');
    await premir(r, 'Enviar denúncia');
    expect(Alert.alert).toHaveBeenCalledWith('Não foi possível denunciar', 'Esta publicação não está disponível.');
    expect(fechar).not.toHaveBeenCalled();
    r.unmount();
  });

  it('bloqueados: lista e desbloqueia', async () => {
    mockSocial.listarBloqueados.mockResolvedValue([{ uid: 'mau', nome: 'Mau Utilizador', avatarUrl: null }]);
    mockSocial.desbloquearUtilizador.mockResolvedValue({ resultado: 'DESBLOQUEADO' });
    Alert.alert.mockImplementation((_t, _m, botoes) => botoes?.find(b => b.text === 'Desbloquear')?.onPress?.());
    const r = await montar(EcraBloqueados);
    expect(textos(r)).toContain('Mau Utilizador');
    await premir(r, 'Desbloquear');
    await act(async () => { await Promise.resolve(); });
    expect(mockSocial.desbloquearUtilizador).toHaveBeenCalledWith('mau');
    expect(mockPub.registarDesbloqueio).toHaveBeenCalledWith('mau');
    expect(textos(r)).toContain('Ninguém bloqueado');
    r.unmount();
  });
});
