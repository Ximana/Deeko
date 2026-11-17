/**
 * Fase 12 - subscrição e publicidade (lado da app). A lógica do servidor (expirar, lembretes, cancelar) está em
 * functions/test/subscricao.test.js. Aqui: estado pela DATA (paridade com o servidor), benefícios, política visível,
 * ecrã/contexto com o Firestore falso, faixa de publicidade (campanhas, subscritor sem anúncios, voltam ao expirar) e deep link.
 */
import React from 'react';
import renderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockId = 'ana';
jest.mock('../src/context/ContextoAutenticacao', () => ({
  useAutenticacao: () => ({ utilizador: mockId ? { id: mockId, telefone: '' } : null }),
}));

const fb = require('../test-utils/firebaseFalso');
const fs = require('fs');
const U = require('../src/utils/subscricao');
const { BENEFICIOS, DIAS_AVISO_RENOVACAO } = require('../src/config/subscricao');
const { POLITICA_SUBSCRICAO, RESUMO_POLITICA } = require('../src/config/politicaSubscricao');
const { PUBLICIDADE } = require('../src/config/publicidade');
const A = require('../src/services/firebase/anuncios');
const { ProvedorTema } = require('../src/context/ContextoTema');
const { ProvedorSubscricao, useSubscricao } = require('../src/context/ContextoSubscricao');
const BannerPublicidade = require('../src/components/BannerPublicidade').default;
const EcraSubscricao = require('../src/screens/Subscricao/EcraSubscricao').default;
const EcraPolitica = require('../src/screens/Subscricao/EcraPoliticaSubscricao').default;
const { destinoDe } = require('../src/navigation/../utils/notificacoesLigacao');
const { ROTAS } = require('../src/navigation/rotas');
const servidorModelo = require('../../../firebase/functions/subscricao/modelo');
const servidorPag = require('../../../firebase/functions/pagamentos/modelo');
const servidorCat = require('../../../firebase/functions/notificacoes/catalogo');

const AGORA = Date.now();
const DIA = 86400000;
const ts = ms => ({ toMillis: () => ms, toDate: () => new Date(ms) });
const tick = () => act(async () => { for (let i = 0; i < 12; i += 1) await fb.tick(); });
const esperar = ms => act(async () => { await new Promise(r => setTimeout(r, ms)); await fb.tick(); });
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
const caminhoSub = uid => `utilizadores/${uid}/subscricao/actual`;
const subDoc = (extra = {}) => ({ planoId: 'mensal', planoNome: 'Mensal', estado: 'ACTIVA', inicio: ts(AGORA - 5 * DIA), fim: ts(AGORA + 25 * DIA), ...extra });

let ctx = null;
function Sonda() {
  ctx = useSubscricao();
  return null;
}
const envolver = filhos => <ProvedorTema><ProvedorSubscricao>{filhos}</ProvedorSubscricao></ProvedorTema>;
async function montar(filhos) {
  let arvore;
  await act(async () => { arvore = renderer.create(envolver(filhos)); });
  await tick();
  return arvore;
}

beforeEach(() => {
  fb.repor();
  mockId = 'ana';
  ctx = null;
});

// ------------------------------------------------------------------------------------------ estado pela data
describe('estadoDaSubscricao (espelha o servidor)', () => {
  const agora = AGORA;
  const iso = ms => new Date(ms).toISOString();

  it('ACTIVA só enquanto o fim não chegou; vencida é EXPIRADA mesmo que o job ainda não a tenha marcado', () => {
    expect(U.estadoDaSubscricao({ estado: 'ACTIVA', fim: iso(agora + DIA) }, agora)).toBe('ACTIVA');
    expect(U.estadoDaSubscricao({ estado: 'ACTIVA', fim: iso(agora - 1) }, agora)).toBe('EXPIRADA');
    expect(U.estadoDaSubscricao({ estado: 'ACTIVA', fim: iso(agora) }, agora)).toBe('EXPIRADA');
    expect(U.estadoDaSubscricao({ estado: 'EXPIRADA', fim: iso(agora + DIA) }, agora)).toBe('EXPIRADA');
    expect(U.estadoDaSubscricao({ estado: 'CANCELADA', fim: iso(agora + DIA) }, agora)).toBe('CANCELADA');
    expect(U.estadoDaSubscricao(null, agora)).toBeNull();
    expect(U.estadoDaSubscricao({ estado: 'ACTIVA' }, agora)).toBeNull();
  });

  it('dá o mesmo resultado que functions/subscricao/modelo.js em todas as combinações', () => {
    const fins = [-3 * DIA, -1, 0, 1, DIA, 30 * DIA];
    for (const estado of ['ACTIVA', 'EXPIRADA', 'CANCELADA']) {
      for (const d of fins) {
        const app = U.estadoDaSubscricao({ estado, fim: iso(agora + d) }, agora);
        const srv = servidorModelo.estadoEfectivo({ estado, fim: new Date(agora + d) }, agora);
        expect({ estado, d, app }).toEqual({ estado, d, app: srv });
        expect(U.subscricaoEstaActiva({ estado, fim: iso(agora + d) }, agora)).toBe(srv === 'ACTIVA');
      }
    }
  });

  it('msAteAoFim: só para a activa; nunca negativo', () => {
    expect(U.msAteAoFim({ estado: 'ACTIVA', fim: iso(agora + 5000) }, agora)).toBe(5000);
    expect(U.msAteAoFim({ estado: 'ACTIVA', fim: iso(agora - 5000) }, agora)).toBeNull();
    expect(U.msAteAoFim({ estado: 'CANCELADA', fim: iso(agora + 5000) }, agora)).toBeNull();
    expect(U.msAteAoFim(null, agora)).toBeNull();
  });

  it('normalizarSubscricao guarda os três estados e o motivo do fim; estado desconhecido não vira outra coisa', () => {
    expect(U.normalizarSubscricao({ fim: 'x', estado: 'CANCELADA', motivoFim: 'EQUIPA' })).toMatchObject({ estado: 'CANCELADA', motivoFim: 'EQUIPA' });
    expect(U.normalizarSubscricao({ fim: 'x', estado: 'EXPIRADA' }).estado).toBe('EXPIRADA');
    expect(U.normalizarSubscricao({ fim: 'x' }).estado).toBe('ACTIVA');
    expect(U.normalizarSubscricao({ fim: 'x', estado: 'XPTO' }).estado).toBe('ACTIVA'); // a data decide depois
    expect(U.normalizarSubscricao({})).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------ benefícios e política
describe('benefícios', () => {
  // Quando uma funcionalidade passar a existir, acrescenta o id aqui E muda o estado em config/subscricao.js: de propósito, são dois passos.
  const IMPLEMENTADOS = ['sem-anuncios'];

  it('só passam a ACTIVO os benefícios cuja funcionalidade existe (hoje: sem anúncios)', () => {
    expect(BENEFICIOS.filter(b => b.estado === 'ACTIVO').map(b => b.id)).toEqual(IMPLEMENTADOS);
    expect(BENEFICIOS.filter(b => b.estado === 'EM_BREVE').map(b => b.id)).toEqual(['estatisticas', 'fezada']);
  });
});

describe('política de cancelamento e reembolso', () => {
  it('usa a mesma janela de reembolso que o servidor e a app (7 dias) — o texto não pode divergir do código', () => {
    expect(U.REEMBOLSO_JANELA_DIAS).toBe(servidorPag.LIMITES.REEMBOLSO_JANELA_DIAS);
    const tudo = POLITICA_SUBSCRICAO.flatMap(s => s.paragrafos).join(' ');
    expect(tudo).toContain(`${U.REEMBOLSO_JANELA_DIAS} dias`);
    expect(RESUMO_POLITICA).toContain(`${U.REEMBOLSO_JANELA_DIAS} dias`);
    expect(tudo).not.toMatch(/undefined|NaN/);
  });

  it('cobre cancelamento, reembolso, renovação e eliminação de conta', () => {
    expect(POLITICA_SUBSCRICAO.map(s => s.id)).toEqual(['funcionamento', 'cancelar', 'reembolso', 'outros']);
    const tudo = POLITICA_SUBSCRICAO.flatMap(s => s.paragrafos).join(' ');
    expect(tudo).toMatch(/renovação automática/);
    expect(tudo).toMatch(/eliminares a tua conta/);
    POLITICA_SUBSCRICAO.forEach(s => expect(s.paragrafos.length).toBeGreaterThan(0));
  });

  it('o aviso no ecrã começa antes do lembrete push do servidor (que vai a 3 dias)', () => {
    expect(DIAS_AVISO_RENOVACAO).toBeGreaterThanOrEqual(servidorModelo.LIMITES.DIAS_AVISO_RENOVACAO);
  });

  it('o ecrã mostra todas as secções, e está na navegação raiz', async () => {
    const arvore = await montar(<EcraPolitica navigation={{ goBack: jest.fn() }} />);
    const t = textos(arvore);
    POLITICA_SUBSCRICAO.forEach(s => expect(t).toContain(s.titulo));
    expect(fs.readFileSync(`${__dirname}/../src/navigation/NavegadorPilhaRaiz.js`, 'utf8')).toContain('ROTAS.SUBSCRICAO_POLITICA');
    // Ligada a partir da Subscrição, do Pagamento e do Estado do pagamento.
    for (const f of ['EcraSubscricao', 'EcraPagamentoSubscricao', 'EcraEstadoPagamento']) {
      expect(fs.readFileSync(`${__dirname}/../src/screens/Subscricao/${f}.js`, 'utf8')).toContain('SUBSCRICAO_POLITICA');
    }
  });
});

// ------------------------------------------------------------------------------------------ anúncios
describe('anúncios (faixa própria)', () => {
  it('ligacaoSegura: só https e mailto', () => {
    expect(A.ligacaoSegura('https://wa.me/244900000000')).toBe('https://wa.me/244900000000');
    expect(A.ligacaoSegura('mailto:pub@deeko.com')).toBe('mailto:pub@deeko.com');
    for (const mau of ['http://x.com', 'javascript:alert(1)', 'tel:123', 'intent://x', 'https://a b', 'mailto:x', '', null, 5]) expect(A.ligacaoSegura(mau)).toBeNull();
  });

  it('converterAnuncio: só activos com texto; link inseguro é descartado', () => {
    expect(A.converterAnuncio('a', { estado: 'ACTIVO', texto: ' Olá ', link: 'http://mau', ordem: 2 })).toMatchObject({ id: 'a', texto: 'Olá', link: null, ordem: 2 });
    expect(A.converterAnuncio('a', { estado: 'INACTIVO', texto: 'x' })).toBeNull();
    expect(A.converterAnuncio('a', { estado: 'ACTIVO', texto: '  ' })).toBeNull();
    expect(A.converterAnuncio('a', null)).toBeNull();
    expect(A.converterAnuncio('a', { estado: 'ACTIVO', texto: 'x', inicio: ts(5), fim: ts(9) })).toMatchObject({ inicioMs: 5, fimMs: 9 });
  });

  it('escolherAnuncio: dentro da janela, a primeira por ordem; nenhuma -> null', () => {
    const l = [
      { id: 'b', texto: 'B', ordem: 1, inicioMs: null, fimMs: null },
      { id: 'a', texto: 'A', ordem: 1, inicioMs: null, fimMs: null },
      { id: 'c', texto: 'C', ordem: 0, inicioMs: AGORA + DIA, fimMs: null }, // ainda não começou
      { id: 'd', texto: 'D', ordem: 0, inicioMs: null, fimMs: AGORA - 1 }, // já acabou
    ];
    expect(A.escolherAnuncio(l, AGORA).id).toBe('a'); // empate por ordem: id
    expect(A.escolherAnuncio(l, AGORA + 2 * DIA).id).toBe('c');
    expect(A.escolherAnuncio([], AGORA)).toBeNull();
    expect(A.escolherAnuncio(null, AGORA)).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------ contexto
describe('ContextoSubscricao — coerência', () => {
  it('pagar → ACTIVA: a subscrição chega do servidor em tempo real e dá o benefício «sem anúncios» (e só esse)', async () => {
    await montar(<Sonda />);
    expect(ctx.subscricaoActiva).toBe(false);
    await act(async () => { fb.escreverDoServidor(caminhoSub('ana'), subDoc()); });
    await tick();
    expect(ctx.estadoSubscricao).toBe('ACTIVA');
    expect(ctx.subscricaoActiva).toBe(true);
    expect(ctx.temBeneficio('sem-anuncios')).toBe(true);
    expect(ctx.temBeneficio('estatisticas')).toBe(false); // EM_BREVE: nunca dá nada
    expect(ctx.temBeneficio('fezada')).toBe(false);
    expect(ctx.temBeneficio('inexistente')).toBe(false);
  });

  it('EXPIRADA e CANCELADA (gravadas pelo servidor) não dão benefícios, mesmo com fim no futuro', async () => {
    await montar(<Sonda />);
    await act(async () => { fb.escreverDoServidor(caminhoSub('ana'), subDoc({ estado: 'EXPIRADA' })); });
    await tick();
    expect(ctx.estadoSubscricao).toBe('EXPIRADA');
    expect(ctx.subscricaoActiva).toBe(false);
    expect(ctx.temBeneficio('sem-anuncios')).toBe(false);
    await act(async () => { fb.escreverDoServidor(caminhoSub('ana'), subDoc({ estado: 'CANCELADA', motivoFim: 'REEMBOLSO' })); });
    await tick();
    expect(ctx.estadoSubscricao).toBe('CANCELADA');
    expect(ctx.subscricaoActiva).toBe(false);
  });

  it('expirar → voltam: no instante do fim a app deixa de a tratar como activa, sem esperar pelo servidor', async () => {
    await montar(<Sonda />);
    await act(async () => { fb.escreverDoServidor(caminhoSub('ana'), subDoc({ fim: ts(Date.now() + 400) })); });
    await tick();
    expect(ctx.subscricaoActiva).toBe(true);
    await esperar(1300); // o documento continua ACTIVA no servidor (o job só corre a cada 15 min)
    expect(ctx.subscricaoActiva).toBe(false);
    expect(ctx.estadoSubscricao).toBe('EXPIRADA');
  });

  it('reinstalar: sem cache, a subscrição volta do servidor e a conta fica «pronta»', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc());
    await montar(<Sonda />);
    expect(ctx.subscricaoPronta).toBe(true);
    expect(ctx.subscricaoActiva).toBe(true);
  });

  it('trocar de conta limpa a subscrição da anterior', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc());
    const arvore = await montar(<Sonda />);
    expect(ctx.subscricaoActiva).toBe(true);
    mockId = 'bia';
    await act(async () => { arvore.update(envolver(<Sonda />)); });
    await tick();
    expect(ctx.subscricaoActiva).toBe(false);
    expect(ctx.subscricao).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------ faixa de publicidade
describe('faixa de publicidade', () => {
  const anuncio = (extra = {}) => ({ anunciante: 'FitStore', texto: '20% em ténis', link: 'https://fitstore.example', estado: 'ACTIVO', ordem: 0, ...extra });

  it('sem subscrição: mostra a campanha do back-office (ou o texto da casa se não houver)', async () => {
    let arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).toContain(PUBLICIDADE.TEXTO);
    arvore.unmount();
    fb.escreverDoServidor('anuncios/a1', anuncio());
    arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).toContain('20% em ténis');
    expect(textos(arvore)).not.toContain(PUBLICIDADE.TEXTO);
  });

  it('campanha inactiva ou fora da janela não aparece', async () => {
    fb.escreverDoServidor('anuncios/a1', anuncio({ estado: 'INACTIVO' }));
    fb.escreverDoServidor('anuncios/a2', anuncio({ texto: 'Futuro', inicio: ts(AGORA + DIA) }));
    fb.escreverDoServidor('anuncios/a3', anuncio({ texto: 'Passado', fim: ts(AGORA - DIA) }));
    const arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).toContain(PUBLICIDADE.TEXTO);
  });

  it('pagar → anúncios desaparecem; expirar → voltam', async () => {
    fb.escreverDoServidor('anuncios/a1', anuncio());
    const arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).toContain('20% em ténis');

    await act(async () => { fb.escreverDoServidor(caminhoSub('ana'), subDoc({ fim: ts(Date.now() + 500) })); });
    await tick();
    expect(textos(arvore)).not.toContain('20% em ténis');
    expect(textos(arvore)).not.toContain(PUBLICIDADE.TEXTO);

    await esperar(1400); // chegou ao fim
    expect(textos(arvore)).toContain('20% em ténis');
  });

  it('subscritor activo nunca vê anúncios (também ao abrir a app)', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc());
    fb.escreverDoServidor('anuncios/a1', anuncio());
    const arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).not.toContain('20% em ténis');
    expect(textos(arvore)).not.toContain(PUBLICIDADE.TEXTO);
  });

  it('subscrição cancelada ou expirada no servidor: os anúncios voltam', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc({ estado: 'EXPIRADA' }));
    const arvore = await montar(<BannerPublicidade />);
    expect(textos(arvore)).toContain(PUBLICIDADE.TEXTO);
  });
});

// ------------------------------------------------------------------------------------------ ecrã Subscrição
describe('ecrã Subscrição', () => {
  const navegacao = () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() });

  it('activa: mostra «Válida até» e o benefício em uso; os «Em breve» continuam em breve', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc());
    const arvore = await montar(<EcraSubscricao navigation={navegacao()} />);
    const t = textos(arvore);
    expect(t).toContain('Subscrição activa');
    expect(t).toContain('Válida até');
    expect(t).toContain('A usar');
    expect(t.match(/Em breve/g)).toHaveLength(2);
    expect(t).toContain(RESUMO_POLITICA.slice(0, 30));
  });

  it('expirada: explica que os anúncios voltaram e oferece renovar', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc({ estado: 'EXPIRADA', fim: ts(AGORA - 2 * DIA) }));
    const arvore = await montar(<EcraSubscricao navigation={navegacao()} />);
    const t = textos(arvore);
    expect(t).toContain('Subscrição expirada');
    expect(t).toContain('Os anúncios voltaram');
    expect(t).toContain('Escolhe o teu plano');
    expect(t).not.toContain('Subscrição activa');
    expect(t).not.toContain('A usar');
  });

  it('cancelada por reembolso: diz-o', async () => {
    fb.escreverDoServidor(caminhoSub('ana'), subDoc({ estado: 'CANCELADA', motivoFim: 'REEMBOLSO', fim: ts(AGORA - DIA) }));
    const t = textos(await montar(<EcraSubscricao navigation={navegacao()} />));
    expect(t).toContain('Subscrição cancelada');
    expect(t).toContain('com o reembolso');
  });

  it('nunca subscreveu: sem cartão de estado', async () => {
    const t = textos(await montar(<EcraSubscricao navigation={navegacao()} />));
    expect(t).not.toContain('Subscrição expirada');
    expect(t).not.toContain('Subscrição activa');
  });
});

// ------------------------------------------------------------------------------------------ notificações
describe('notificações da subscrição', () => {
  it('abrem o ecrã Subscrição (pilha raiz) e todos os tipos novos do servidor têm destino', () => {
    expect(destinoDe({ ecra: 'SUBSCRICAO' })).toEqual({ raiz: true, ecra: ROTAS.SUBSCRICAO, params: undefined });
    for (const tipo of ['SUBSCRICAO_A_EXPIRAR', 'SUBSCRICAO_EXPIRADA', 'SUBSCRICAO_CANCELADA']) {
      expect(servidorCat.definicaoDe(tipo).ecra).toBe('SUBSCRICAO');
    }
  });
});
