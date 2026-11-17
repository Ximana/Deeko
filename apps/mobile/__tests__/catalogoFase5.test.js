/**
 * Fase 5 - lado da app: o que o back-office activa aparece na app (Desafios, Loja, Parceiros,
 * Planos), e SÓ isso (rascunhos, inactivos, terminados, sem stock ou de parceiro inactivo não).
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
let mockDemo = false;
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ eDemo: mockDemo, utilizador: { id: 'ana', saldoPontos: 500 } }),
}));

const fb = require('../test-utils/firebaseFalso');
const { ProvedorTema } = require('../src/context/ContextoTema');
const catalogo = require('../src/services/firebase/catalogo');
const { reporCatalogo } = require('../src/utils/useCatalogo');
const EcraLoja = require('../src/screens/Fezada/EcraLoja').default;
const EcraParceiros = require('../src/screens/Fezada/EcraParceiros').default;
const EcraListaDesafios = require('../src/screens/Desafios/EcraListaDesafios').default;
const EcraDetalheRecompensa = require('../src/screens/Fezada/EcraDetalheRecompensa').default;
const EcraDetalheDesafio = require('../src/screens/Desafios/EcraDetalheDesafio').default;

const AGORA = Date.now(); // datas relativas a agora (não se simula o relógio: o Jest do RN precisa dele)
const dia = n => new Date(AGORA + n * 86400000);
const ts = d => ({ toMillis: () => d.getTime(), toDate: () => d });
const tick = () => act(async () => { for (let i = 0; i < 12; i += 1) await fb.tick(); });
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: () => () => {} });

const desafio = (extra = {}) => ({
  titulo: 'Corre 30 km', tipo: 'DISTANCIA', unidade: 'km', ambito: 'INDIVIDUAL', meta: 30, tiposActividade: ['CORRIDA'],
  inicio: ts(dia(-1)), fim: ts(dia(9)), pontosBonus: null, estado: 'ACTIVO', ...extra,
});
const parceiro = (extra = {}) => ({ nome: 'FitStore', categoria: 'DESPORTO', descricao: 'Loja', logoUrl: null, logo: { cor: '#E63946', icone: 'dumbbell' }, estado: 'ACTIVO', ...extra });
const recompensa = (extra = {}) => ({ titulo: '10% desconto', pontosNecessarios: 300, categoria: 'DESCONTOS', parceiroId: 'p1', stock: null, validaAte: null, estado: 'ACTIVO', ...extra });

// Só o texto visível (a árvore tem referências circulares nas props).
const textos = arvore => {
  const sai = [];
  const visita = n => {
    if (n == null) return;
    if (typeof n === 'string') sai.push(n);
    else if (Array.isArray(n)) n.forEach(visita);
    else visita(n.children);
  };
  visita(arvore.toJSON());
  return sai.join(' | ');
};

beforeEach(() => {
  fb.repor();
  reporCatalogo();
  mockDemo = false;
});

describe('conversores', () => {
  it('desafio: calcula os dias que faltam; a participação junta-se depois (Fase 6)', () => {
    const d = catalogo.converterDesafio('d1', desafio(), AGORA);
    expect(d).toMatchObject({ id: 'd1', meta: 30, unidade: 'km', diasRestantes: 9, progresso: 0, aInscrito: false, participantes: 0 });
  });

  it('rejeita documentos mal formados em vez de rebentar o ecrã', () => {
    expect(catalogo.converterDesafio('x', { titulo: 'a' })).toBeNull();
    expect(catalogo.converterDesafio('x', desafio({ meta: 0 }))).toBeNull();
    expect(catalogo.converterDesafio('x', desafio({ fim: null }))).toBeNull();
    expect(catalogo.converterParceiro('x', { categoria: 'DESPORTO' })).toBeNull();
    expect(catalogo.converterRecompensa('x', recompensa({ pontosNecessarios: 0 }))).toBeNull();
    expect(catalogo.converterRecompensa('x', recompensa({ parceiroId: undefined }))).toBeNull();
    expect(catalogo.converterPlano('x', { nome: 'Mensal', duracaoDias: 0, preco: 10 })).toBeNull();
    expect(catalogo.converterPlano('x', { nome: 'Mensal', duracaoDias: 30, preco: -1 })).toBeNull();
  });

  it('desafio só em curso: ainda não começou ou já terminou não se mostra', () => {
    const c = x => catalogo.converterDesafio('d', desafio(x), AGORA);
    expect(catalogo.desafioEmCurso(c({}), AGORA)).toBe(true);
    expect(catalogo.desafioEmCurso(c({ fim: ts(dia(-0.1)) }), AGORA)).toBe(false);
    expect(catalogo.desafioEmCurso(c({ inicio: ts(dia(2)), fim: ts(dia(9)) }), AGORA)).toBe(false);
  });

  it('recompensas: só com parceiro activo, dentro da validade e com stock', () => {
    const parceiros = [catalogo.converterParceiro('p1', parceiro())];
    const r = (id, x) => catalogo.converterRecompensa(id, recompensa(x));
    const lista = catalogo.juntarRecompensas([
      r('ok', {}),
      r('ok-stock', { stock: 3 }),
      r('sem-stock', { stock: 0 }),
      r('expirada', { validaAte: ts(dia(-1)) }),
      r('sem-parceiro', { parceiroId: 'p2' }),
      r('barata', { pontosNecessarios: 100 }),
    ], parceiros, AGORA);
    expect(lista.map(x => x.id)).toEqual(['barata', 'ok', 'ok-stock']); // ordenadas por pontos
    expect(lista[0].parceiro).toBe('FitStore');
    expect(lista[0].marca.logo.cor).toBe('#E63946');
  });
});

describe('leitura do Firestore', () => {
  it('lê só o que o back-office pôs ACTIVO e em curso (rascunhos e arquivados ficam de fora)', async () => {
    const { docs } = fb.estado;
    docs.set('desafios/a', desafio({ titulo: 'A' }));
    docs.set('desafios/rascunho', desafio({ titulo: 'R', estado: 'RASCUNHO' }));
    docs.set('desafios/arquivado', desafio({ titulo: 'Q', estado: 'ARQUIVADO' }));
    docs.set('desafios/acabou', desafio({ titulo: 'Z', fim: ts(dia(-2)), inicio: ts(dia(-20)) }));
    docs.set('desafios/b', desafio({ titulo: 'B', fim: ts(dia(3)) }));
    expect((await catalogo.listarDesafios(AGORA)).map(d => d.titulo)).toEqual(['B', 'A']); // acaba primeiro, primeiro

    docs.set('parceiros/p1', parceiro());
    docs.set('parceiros/p2', parceiro({ nome: 'Antigo', estado: 'INACTIVO' }));
    expect((await catalogo.listarParceiros()).map(p => p.nome)).toEqual(['FitStore']);

    docs.set('planosSubscricao/anual', { nome: 'Anual', duracaoDias: 365, preco: 14000, ordem: 3, estado: 'ACTIVO' });
    docs.set('planosSubscricao/mensal', { nome: 'Mensal', duracaoDias: 30, preco: 1500, ordem: 1, estado: 'ACTIVO' });
    docs.set('planosSubscricao/velho', { nome: 'Velho', duracaoDias: 30, preco: 900, ordem: 0, estado: 'INACTIVO' });
    expect((await catalogo.listarPlanosCatalogo()).map(p => p.id)).toEqual(['mensal', 'anual']);
  });
});

describe('ecrãs', () => {
  async function montar(Ecra, props = {}) {
    let arvore;
    await act(async () => { arvore = renderer.create(<ProvedorTema><Ecra navigation={nav()} route={{ params: {} }} {...props} /></ProvedorTema>); });
    await tick();
    return arvore;
  }

  it('Loja: o que o back-office activou aparece (e não aparece o que ficou escondido)', async () => {
    fb.estado.docs.set('parceiros/p1', parceiro());
    fb.estado.docs.set('parceiros/p2', parceiro({ nome: 'ParceiroInactivo', estado: 'INACTIVO' }));
    fb.estado.docs.set('recompensas/r1', recompensa({ titulo: 'Desconto Visível' }));
    fb.estado.docs.set('recompensas/r2', recompensa({ titulo: 'Rascunho Escondido', estado: 'RASCUNHO' }));
    fb.estado.docs.set('recompensas/r3', recompensa({ titulo: 'DoInactivo', parceiroId: 'p2' }));
    const t = textos(await montar(EcraLoja));
    expect(t).toContain('Desconto Visível');
    expect(t).toContain('FitStore');
    expect(t).not.toContain('Rascunho Escondido');
    expect(t).not.toContain('DoInactivo');
    expect(t).not.toContain('Barra proteica grátis'); // exemplos da demo não vazam para contas reais
  });

  it('Loja: sem nada activo mostra o estado vazio; com a leitura a falhar mostra o erro (não "sem recompensas")', async () => {
    expect(textos(await montar(EcraLoja))).toContain('Sem recompensas por agora');
    reporCatalogo();
    const original = fb.firestore.getDocs;
    fb.firestore.getDocs = async () => { throw Object.assign(new Error('x'), { code: 'firestore/unavailable' }); };
    try {
      expect(textos(await montar(EcraLoja))).toContain('Não foi possível carregar');
    } finally { fb.firestore.getDocs = original; }
  });

  it('Parceiros e Desafios: só os activos', async () => {
    fb.estado.docs.set('parceiros/p1', parceiro({ nome: 'Marca Activa' }));
    fb.estado.docs.set('parceiros/p2', parceiro({ nome: 'Marca Inactiva', estado: 'INACTIVO' }));
    const tp = textos(await montar(EcraParceiros));
    expect(tp).toContain('Marca Activa');
    expect(tp).not.toContain('Marca Inactiva');

    fb.estado.docs.set('desafios/a', desafio({ titulo: 'Desafio Novo' }));
    fb.estado.docs.set('desafios/b', desafio({ titulo: 'Desafio Rascunho', estado: 'RASCUNHO' }));
    const td = textos(await montar(EcraListaDesafios));
    expect(td).toContain('Desafio Novo');
    expect(td).toMatch(/Faltam 9 dias/);
    expect(td).not.toContain('Desafio Rascunho');
    expect(td).not.toContain('Corre 30km este mês'); // exemplos da demo
  });

  it('contas reais: o resgate é real (Fase 10, ver resgatesFase10.test.js); a participação é real (Fase 6)', async () => {
    fb.estado.docs.set('parceiros/p1', parceiro());
    fb.estado.docs.set('recompensas/r1', recompensa({ titulo: 'Desconto Visível', pontosNecessarios: 100 }));
    const r = await montar(EcraDetalheRecompensa, { route: { params: { id: 'r1' } } });
    expect(textos(r)).toContain('Resgatar agora');
    expect(textos(r)).not.toContain('Troca em breve');

    // Fase 6: o botão já participa a sério (ver desafiosFase6.test.js).
    fb.estado.docs.set('desafios/a', desafio({ titulo: 'Desafio Novo' }));
    const d = await montar(EcraDetalheDesafio, { route: { params: { id: 'a' } } });
    expect(textos(d)).toContain('Participar no desafio');
    expect(textos(d)).not.toContain('Participação em breve');
  });

  it('detalhe de algo que já não existe: mensagem clara (nunca o primeiro item por engano)', async () => {
    fb.estado.docs.set('parceiros/p1', parceiro());
    fb.estado.docs.set('recompensas/r1', recompensa());
    expect(textos(await montar(EcraDetalheRecompensa, { route: { params: { id: 'apagada' } } }))).toContain('Recompensa indisponível');
    expect(textos(await montar(EcraDetalheDesafio, { route: { params: { id: 'apagado' } } }))).toContain('Desafio indisponível');
  });

  it('sessão demo: continua com os exemplos e sem tocar no Firestore', async () => {
    mockDemo = true;
    const espiao = jest.spyOn(fb.firestore, 'getDocs');
    const t = textos(await montar(EcraLoja));
    expect(t).toContain('Barra proteica grátis');
    expect(espiao).not.toHaveBeenCalled();
    const r = await montar(EcraDetalheRecompensa, { route: { params: { id: 'r2' } } });
    expect(textos(r)).toContain('Resgatar agora');
    espiao.mockRestore();
  });
});
