/**
 * Fase 4 - lado da app: regras lidas do servidor, extracto lido do livro, ecrãs de pontos/níveis.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const fb = require('../test-utils/firebaseFalso');
const { ProvedorTema } = require('../src/context/ContextoTema');
const { ProvedorAutenticacao, useAutenticacao } = require('../src/context/ContextoAutenticacao');
const pontos = require('../src/services/firebase/pontos');
const { REGRAS_PONTUACAO_OMISSAO } = require('../src/utils/regrasPontuacao');

const tick = () => act(async () => { for (let i = 0; i < 10; i += 1) await fb.tick(); });

beforeEach(() => {
  fb.repor();
  pontos.reporRegrasPontuacao();
});

describe('regras lidas de configuracao/regrasPontuacao', () => {
  it('sem documento (ou sem rede) ficam as regras por omissão', async () => {
    expect(pontos.regrasPontuacaoActuais()).toEqual(REGRAS_PONTUACAO_OMISSAO);
    await pontos.carregarRegrasPontuacao({ forcar: true });
    expect(pontos.regrasPontuacaoActuais()).toEqual(REGRAS_PONTUACAO_OMISSAO);
  });

  it('usa o documento do servidor e rejeita valores inválidos', async () => {
    fb.estado.docs.set('configuracao/regrasPontuacao', { versao: 4, pontosPorKm: { CORRIDA: 33, CICLISMO: -1 }, pontosPorMinuto: 'x' });
    const r = await pontos.carregarRegrasPontuacao({ forcar: true });
    expect(r.versao).toBe(4);
    expect(r.pontosPorKm.CORRIDA).toBe(33);
    expect(r.pontosPorKm.CICLISMO).toBe(REGRAS_PONTUACAO_OMISSAO.pontosPorKm.CICLISMO);
    expect(r.pontosPorMinuto).toBe(REGRAS_PONTUACAO_OMISSAO.pontosPorMinuto);
  });
});

describe('livro de pontos', () => {
  const movimento = (n, extra = {}) => ({
    tipo: 'GANHO_ACTIVIDADE', pontos: 10 * n, saldoApos: 10 * n, seq: n, descricao: `Actividade ${n}`,
    actividadeId: 'x', criadoEm: { toMillis: () => 1000 * n }, ocorreuEm: { toMillis: () => Date.UTC(2026, 9, n) }, ...extra,
  });

  it('observarTransaccoes entrega a 1.ª página por ordem inversa (seq) e em tempo real', async () => {
    for (let n = 1; n <= 5; n += 1) fb.estado.docs.set(`utilizadores/ana/transaccoes/m${n}`, movimento(n));
    fb.estado.docs.set('utilizadores/bruno/transaccoes/z', movimento(99)); // de outro utilizador: nunca aparece
    const vistos = [];
    const parar = pontos.observarTransaccoes('ana', r => vistos.push(r), () => {}, { limite: 3 });
    await tick();
    expect(vistos[0].itens.map(i => i.id)).toEqual(['m5', 'm4', 'm3']);
    expect(vistos[0].fim).toBe(false);
    expect(vistos[0].itens[0]).toMatchObject({ tipo: 'GANHO_ACTIVIDADE', pontos: 50, descricao: 'Actividade 5' });
    expect(vistos[0].itens[0].data).toBe(new Date(Date.UTC(2026, 9, 5)).toISOString());

    // O servidor acrescenta um movimento: a app recebe-o sozinha.
    await act(async () => { fb.escreverDoServidor('utilizadores/ana/transaccoes/m6', movimento(6)); });
    await tick();
    expect(vistos[vistos.length - 1].itens[0].id).toBe('m6');
    parar();
  });

  it('listarTransaccoes pagina a partir do último item', async () => {
    for (let n = 1; n <= 5; n += 1) fb.estado.docs.set(`utilizadores/ana/transaccoes/m${n}`, movimento(n));
    const p1 = await pontos.listarTransaccoes({ uid: 'ana', limite: 3 });
    expect(p1.itens.map(i => i.id)).toEqual(['m5', 'm4', 'm3']);
    expect(p1.fim).toBe(false);
    const p2 = await pontos.listarTransaccoes({ uid: 'ana', depoisDe: p1.itens[2], limite: 3 });
    expect(p2.itens.map(i => i.id)).toEqual(['m2', 'm1']);
    expect(p2.fim).toBe(true);
  });

  it('estornos aparecem com sinal negativo e a soma do extracto bate com o saldo', async () => {
    const livro = [movimento(1, { pontos: 140, saldoApos: 140 }), movimento(2, { pontos: 15, saldoApos: 155, tipo: 'BONUS_STREAK' }), movimento(3, { pontos: -140, saldoApos: 15, tipo: 'ESTORNO' })];
    livro.forEach((m, i) => fb.estado.docs.set(`utilizadores/ana/transaccoes/m${i + 1}`, m));
    const { itens } = await pontos.listarTransaccoes({ uid: 'ana', limite: 30 });
    expect(itens.reduce((s, i) => s + i.pontos, 0)).toBe(15);
    expect(itens[0].saldoApos).toBe(15);
  });
});

describe('ecrãs (uma sessão, vários ecrãs)', () => {
  const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
  const texto = arvore => folhas(arvore.toJSON()).join(' | ');

  it('Histórico, Carteira e Níveis lêem do servidor: livro, saldo e quilómetros', async () => {
    const Historico = require('../src/screens/Perfil/EcraHistoricoPontos').default;
    const Carteira = require('../src/screens/Fezada/EcraCarteiraPontos').default;
    const Niveis = require('../src/screens/Desafios/EcraNiveis').default;
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };

    let aut;
    let trocar;
    const Sonda = () => { aut = useAutenticacao(); return null; };
    const Palco = () => {
      const [Ecra, setEcra] = React.useState(() => Historico);
      trocar = setEcra;
      return <Ecra navigation={navigation} />;
    };
    let arvore;
    await act(async () => {
      arvore = renderer.create(<ProvedorTema><ProvedorAutenticacao><Sonda /><Palco /></ProvedorAutenticacao></ProvedorTema>);
    });
    const conta = fb.criarContaRegistada();
    await act(async () => { await aut.login(conta.email, conta.senha); });
    await tick();
    const perfil = () => fb.estado.docs.get(`utilizadores/${conta.uid}`);

    // 1) Histórico: conta nova = estado vazio (nunca os exemplos da sessão demo).
    let t = texto(arvore);
    expect(t).toContain('Sem transacções');
    expect(t).not.toContain('Kibidi');

    // 2) Carteira: o servidor credita (saldo no perfil + movimentos no livro) e a app mostra.
    await act(async () => { trocar(() => Carteira); });
    await act(async () => {
      fb.escreverDoServidor(`utilizadores/${conta.uid}`, { ...perfil(), saldoPontos: 155 });
      fb.escreverDoServidor(`utilizadores/${conta.uid}/transaccoes/m1`, { tipo: 'GANHO_ACTIVIDADE', pontos: 140, saldoApos: 140, seq: 1, descricao: 'Kibidi matinal', ocorreuEm: { toMillis: () => Date.UTC(2026, 9, 29) } });
      fb.escreverDoServidor(`utilizadores/${conta.uid}/transaccoes/m2`, { tipo: 'BONUS_STREAK', pontos: 15, saldoApos: 155, seq: 2, descricao: 'Bónus de 3 dias seguidos', ocorreuEm: { toMillis: () => Date.UTC(2026, 9, 29) } });
    });
    await tick();
    t = texto(arvore);
    expect(t).toContain('155 |  pontos');
    expect(t).toContain('Kibidi matinal');
    expect(t).toContain('Bónus de 3 dias seguidos');
    expect(t).toContain('+140');
    expect(t).toContain('+15');

    // 3) Níveis: vêm dos QUILÓMETROS. Saldo a zero (gastou tudo) e o nível não desce.
    await act(async () => { trocar(() => Niveis); });
    await act(async () => { fb.escreverDoServidor(`utilizadores/${conta.uid}`, { ...perfil(), saldoPontos: 0, distanciaTotalKm: 160.5 }); });
    await tick();
    t = texto(arvore);
    expect(t).toContain('Mau');
    expect(t).toContain('160,5 km');
    expect(t).toContain('Gastar pontos nunca te faz descer de nível');
    await act(async () => { arvore.unmount(); });
  });
});
