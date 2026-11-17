/**
 * Fase 3/4 - ao nível dos providers e ecrãs: concluir/eliminar (sem pontos locais), recuperação da
 * gravação depois de a app ser fechada, lista e Detalhe a ler do servidor/telemóvel.
 */
import React from 'react';
import { Alert } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ProvedorTema } from '../src/context/ContextoTema';
import { ProvedorAutenticacao, useAutenticacao } from '../src/context/ContextoAutenticacao';
import { ProvedorActividades, useActividades } from '../src/context/ContextoActividades';
import { ProvedorActividadeEmCurso, useActividadeEmCurso } from '../src/context/ContextoActividadeEmCurso';
import EcraActividades from '../src/screens/Perfil/EcraActividades';
import EcraDetalheActividade from '../src/screens/Actividades/EcraDetalheActividade';
import { construirActividade, gerarIdActividade } from '../src/utils/actividadeModelo';
import { criarPersistidor } from '../src/services/actividades/emCursoArmazenamento';
import { guardarActividadeLocal } from '../src/services/actividades/armazenamentoLocal';
import { enviarActividade } from '../src/services/firebase/actividades';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const fb = require('../test-utils/firebaseFalso');
const auth = require('@react-native-firebase/auth');

const T0 = Date.UTC(2026, 9, 1, 8, 0, 0);
const tick = () => act(async () => { for (let i = 0; i < 10; i++) await fb.tick(); });
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });
const folhas = no => (no == null ? [] : typeof no === 'string' ? [no] : Array.isArray(no) ? no.flatMap(folhas) : folhas(no.children));
const textos = r => folhas(r.toJSON()).join(' | ');

let aut;
let act_;
let curso;
const Sonda = () => { aut = useAutenticacao(); act_ = useActividades(); curso = useActividadeEmCurso(); return null; };

async function montar(filhos = null) {
  let r;
  await act(async () => {
    r = renderer.create(
      <ProvedorTema>
        <ProvedorAutenticacao>
          <ProvedorActividades>
            <ProvedorActividadeEmCurso>
              <Sonda />
              {filhos}
            </ProvedorActividadeEmCurso>
          </ProvedorActividades>
        </ProvedorAutenticacao>
      </ProvedorTema>,
    );
  });
  await tick();
  return r;
}

function pontos(n, passo = 3, inicio = T0) {
  return Array.from({ length: n }, (_, i) => ({
    latitude: -8.8383 + i * 0.00008, longitude: 13.2344, timestamp: inicio + i * passo * 1000, precisao: 5,
  }));
}
function concluida(uid, { id = gerarIdActividade(uid, T0 + 5), titulo = 'Kibidi de teste', inicioMs = T0, n = 60, pontosEstimados = 12 } = {}) {
  const ps = pontos(n, 3, inicioMs);
  return construirActividade({
    id, utilizadorId: uid, tipo: 'CORRIDA', titulo, inicioMs, fimMs: ps[n - 1].timestamp, duracaoSeg: (n - 1) * 3,
    distanciaKm: 2.1, pontos: ps, pontosEstimados,
  });
}

let conta;
async function entrar() {
  conta = fb.criarContaRegistada();
  await auth.signInWithEmailAndPassword(null, conta.email, conta.senha);
}

beforeEach(async () => {
  fb.repor();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('concluir e eliminar (conta real)', () => {
  it('concluir guarda no telemóvel e sincroniza em segundo plano - SEM somar pontos (só o servidor credita)', async () => {
    await entrar();
    await montar();
    expect(act_.uid).toBe(conta.uid);

    const { actividade, segmentos } = concluida(conta.uid);
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await tick();

    // Mesmo com `pontosEstimados: 12` na actividade, o saldo e os contadores não mexem.
    expect(aut.utilizador).toMatchObject({ saldoPontos: 0, totalActividades: 0 });
    expect(fb.estado.docs.has(`actividades/${actividade.id}`)).toBe(true);
    expect(fb.estado.docs.get(`actividades/${actividade.id}`).estadoValidacao).toBe('PENDENTE');
    expect(fb.estado.commits).toHaveLength(1);
    // Nada ficou guardado no telemóvel como "pontos meus".
    expect(await AsyncStorage.getItem(`@deeko/progresso/${conta.uid}`)).toBeNull();
  });

  it('em modo avião fica guardada; ao voltar a rede sincroniza uma só vez', async () => {
    await entrar();
    await montar();
    fb.estado.servidorOffline = true;
    const { actividade, segmentos } = concluida(conta.uid);
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await tick();
    expect(fb.estado.docs.has(`actividades/${actividade.id}`)).toBe(false);
    expect(act_.fila.pendentes).toBe(1);

    fb.estado.servidorOffline = false;
    await act(async () => { await act_.sincronizarAgora(); });
    await act(async () => { await act_.sincronizarAgora(); });
    await tick();
    expect(fb.estado.commits).toHaveLength(1);
    expect(act_.fila.pendentes).toBe(0);
  });

  it('eliminar marca a actividade como eliminada e não mexe nos pontos (o servidor estorna)', async () => {
    await entrar();
    await montar();
    const { actividade, segmentos } = concluida(conta.uid);
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await tick();
    // O servidor já tinha creditado (simulado): o perfil muda sem a app fazer nada.
    expect(aut.utilizador.saldoPontos).toBe(0);

    await act(async () => { await act_.eliminar({ id: actividade.id, pontosGanhos: 12 }); });
    await tick();
    expect(fb.estado.docs.get(`actividades/${actividade.id}`).eliminada).toBe(true);
    expect(aut.utilizador).toMatchObject({ saldoPontos: 0, totalActividades: 0 }); // nada subtraído localmente

    // eliminar outra vez não rebenta nem duplica
    await act(async () => { await act_.eliminar({ id: actividade.id, pontosGanhos: 12 }); });
    expect(aut.utilizador.saldoPontos).toBe(0);
  });

  it('eliminar uma actividade que nunca saiu do telemóvel: não chega a existir no servidor', async () => {
    await entrar();
    await montar();
    fb.estado.servidorOffline = true;
    const { actividade, segmentos } = concluida(conta.uid);
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await act(async () => { await act_.eliminar({ id: actividade.id, pontosGanhos: 12 }); });
    fb.estado.servidorOffline = false;
    await act(async () => { await act_.sincronizarAgora(); });
    expect(aut.utilizador).toMatchObject({ saldoPontos: 0, totalActividades: 0 });
    expect([...fb.estado.docs.keys()].filter(k => k.startsWith('actividades/'))).toHaveLength(0);
  });

  it('se o telemóvel não conseguir guardar, concluir falha (a gravação em curso não pode ser apagada)', async () => {
    await entrar();
    await montar();
    const original = AsyncStorage.multiSet;
    AsyncStorage.multiSet = async () => { throw new Error('sem espaço'); };
    const { actividade, segmentos } = concluida(conta.uid);
    let erro;
    await act(async () => { await act_.concluir({ actividade, segmentos }).catch(e => { erro = e; }); });
    AsyncStorage.multiSet = original;
    expect(erro).toBeDefined();
    expect(aut.utilizador.saldoPontos).toBe(0);
  });
});

describe('recuperação da gravação em curso', () => {
  const gravacao = (extra = {}) => ({
    id: gerarIdActividade('u1', T0), tipo: 'CICLISMO', inicioMs: T0, pausadaDesdeMs: null, totalPausadoMs: 0,
    pontos: pontos(40), totalPontosRecebidos: 40, totalPontosFicticios: 0, ultimoPontoAceiteMs: T0 + 39 * 3000, pausaAutomatica: false, ...extra,
  });

  it('reabrir depois de o sistema fechar a app repõe o percurso e deixa em pausa desde o último sinal', async () => {
    const g = gravacao();
    await criarPersistidor().guardar(g);
    // O último sinal de vida foi há muito: recua a marca de gravação do estado guardado.
    const meta = JSON.parse(await AsyncStorage.getItem('@deeko/actividadeEmCurso'));
    await AsyncStorage.setItem('@deeko/actividadeEmCurso', JSON.stringify({ ...meta, _guardadoMs: g.ultimoPontoAceiteMs }));
    await montar();
    expect(curso.emCurso).toBe(true);
    expect(curso.actividade.pontos).toHaveLength(40);
    expect(curso.actividade).toMatchObject({ id: g.id, recuperada: true });
    expect(curso.pausada).toBe(true);
    expect(curso.actividade.pausadaDesdeMs).toBeGreaterThanOrEqual(g.ultimoPontoAceiteMs);
    expect(curso.actividade.pausadaDesdeMs).toBeLessThan(Date.now() - 60 * 60 * 1000); // não conta a lacuna

    act(() => curso.confirmarRecuperacao());
    expect(curso.actividade.recuperada).toBe(false);
    act(() => curso.retomar());
    expect(curso.pausada).toBe(false);
  });

  it('uma interrupção curta (< 2 min) retoma sem pedir nada', async () => {
    await criarPersistidor().guardar(gravacao({ inicioMs: Date.now() - 60000, ultimoPontoAceiteMs: Date.now() - 10000 }));
    await montar();
    expect(curso.emCurso).toBe(true);
    expect(curso.actividade.recuperada).toBeUndefined();
    expect(curso.pausada).toBe(false);
  });

  it('se a actividade já tinha sido concluída e guardada antes de a app morrer, descarta a gravação (sem duplicar)', async () => {
    const g = gravacao();
    await criarPersistidor().guardar(g);
    const { actividade, segmentos } = concluida('u1', { id: g.id });
    await guardarActividadeLocal(actividade, segmentos);
    await montar();
    expect(curso.emCurso).toBe(false);
    expect(await AsyncStorage.getItem('@deeko/actividadeEmCurso')).toBeNull();
  });

  it('iniciar gera já o id definitivo, que se mantém até concluir', async () => {
    await entrar();
    await montar();
    await act(async () => { await curso.iniciar('CORRIDA'); });
    expect(curso.actividade.id.startsWith(`${conta.uid}-`)).toBe(true);
    const id = curso.actividade.id;
    act(() => curso.pausar());
    act(() => curso.retomar());
    expect(curso.actividade.id).toBe(id);
    await tick();
    const guardado = JSON.parse(await AsyncStorage.getItem('@deeko/actividadeEmCurso'));
    expect(guardado.id).toBe(id);
    expect(guardado.pontos).toBeUndefined(); // os pontos vão em blocos à parte
  });
});

describe('ecrãs a ler do servidor', () => {
  async function actividadeNoServidor(uid, opcoes) {
    const { actividade, segmentos } = concluida(uid, opcoes);
    await enviarActividade(actividade, segmentos);
    return actividade;
  }

  it('Actividades (conta real): mostra o histórico do servidor e NÃO os exemplos da app', async () => {
    await entrar();
    await actividadeNoServidor(conta.uid, { titulo: 'Kibidi do Mussulo' });
    const r = await montar(<EcraActividades navigation={nav()} />);
    await tick();
    const t = textos(r);
    expect(t).toContain('Kibidi do Mussulo');
    expect(t).not.toContain('Kibidi matinal'); // exemplo de dadosSimulados
  });

  it('Actividades: o que ainda não sincronizou aparece na mesma, com aviso', async () => {
    await entrar();
    const r = await montar(<EcraActividades navigation={nav()} />);
    fb.estado.servidorOffline = true;
    const { actividade, segmentos } = concluida(conta.uid, { titulo: 'Pedalada sem rede' });
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await tick();
    const t = textos(r);
    expect(t).toContain('Pedalada sem rede');
    expect(t).toContain('a aguardar sincronização');
  });

  it('Actividades (demo): mostra os exemplos', async () => {
    let r;
    await act(async () => {
      r = renderer.create(
        <ProvedorTema>
          <ProvedorAutenticacao>
            <ProvedorActividades>
              <ProvedorActividadeEmCurso>
                <Sonda />
                <EcraActividades navigation={nav()} />
              </ProvedorActividadeEmCurso>
            </ProvedorActividades>
          </ProvedorAutenticacao>
        </ProvedorTema>,
      );
    });
    await tick();
    await act(async () => { await aut.entrarComoDemo(); });
    await tick();
    expect(textos(r)).toContain('Kibidi matinal');
  });

  it('Detalhe de uma actividade ainda por enviar mostra o aviso de sincronização e o percurso local', async () => {
    await entrar();
    fb.estado.servidorOffline = true;
    const r = await montar();
    const { actividade, segmentos } = concluida(conta.uid, { titulo: 'Detalhe offline' });
    await act(async () => { await act_.concluir({ actividade, segmentos }); });
    await act(async () => {
      r.update(
        <ProvedorTema>
          <ProvedorAutenticacao>
            <ProvedorActividades>
              <ProvedorActividadeEmCurso>
                <Sonda />
                <EcraDetalheActividade navigation={nav()} route={{ params: { id: actividade.id } }} />
              </ProvedorActividadeEmCurso>
            </ProvedorActividades>
          </ProvedorAutenticacao>
        </ProvedorTema>,
      );
    });
    await tick();
    const t = textos(r);
    expect(t).toContain('Detalhe offline');
    expect(t).toContain('Guardada neste telemóvel');
  });

  it('Detalhe de uma actividade que já não existe diz isso, sem inventar uma de exemplo', async () => {
    await entrar();
    const r = await montar(<EcraDetalheActividade navigation={nav()} route={{ params: { id: `${conta.uid}-nao-existe` } }} />);
    await tick();
    expect(textos(r)).toContain('já não existe');
  });
});
