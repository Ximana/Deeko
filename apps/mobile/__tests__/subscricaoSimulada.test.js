// Servidor simulado da sessão demo: o estado muda com o tempo.
jest.mock(
  '@react-native-async-storage/async-storage',
  () => {
    const memoria = {};
    return {
      __esModule: true,
      default: {
        getItem: async k => (k in memoria ? memoria[k] : null),
        setItem: async (k, v) => { memoria[k] = v; },
        removeItem: async k => { delete memoria[k]; },
      },
    };
  },
  { virtual: true },
);

import { subscricaoSimulada as api } from '../src/utils/subscricaoSimulada';

const T0 = new Date('2026-10-07T10:00:00Z').getTime();
let relogio;

beforeEach(() => {
  relogio = jest.spyOn(Date, 'now').mockReturnValue(T0);
});
afterEach(() => relogio.mockRestore());

const avancarSegundos = s => relogio.mockReturnValue(T0 + s * 1000);
const dados = r => r.data.dados;

// Os testes partilham o armazenamento: cada um acaba com o seu pagamento num estado final.
describe('Multicaixa Express', () => {
  it('confirma ao fim de poucos segundos e activa a subscrição', async () => {
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456789' }));
    expect(p.estado).toBe('PENDENTE');
    expect(dados(await api.obterMinha())).toBeNull();

    avancarSegundos(7);
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('PAGO');
    const sub = dados(await api.obterMinha());
    expect(sub.estado).toBe('ACTIVA');
    expect(new Date(sub.fim).getTime()).toBe(T0 + 7000 + 30 * 24 * 3600 * 1000);
  });

  it('só permite um pagamento por concluir e rejeita número inválido', async () => {
    avancarSegundos(100);
    await expect(api.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '123' }))
      .rejects.toMatchObject({ response: { status: 422 } });
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456700' }));
    await expect(api.criarPagamento({ planoId: 'anual', metodo: 'REFERENCIA' }))
      .rejects.toMatchObject({ response: { status: 409 } });
    avancarSegundos(107);
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('RECUSADO'); // termina em "00"
  });
});

describe('Referência e transferência', () => {
  it('gera referência e prolonga a subscrição já activa', async () => {
    avancarSegundos(200);
    const antes = dados(await api.obterMinha());
    const p = dados(await api.criarPagamento({ planoId: 'trimestral', metodo: 'REFERENCIA' }));
    expect(p.referencia.numero).toMatch(/^\d{9}$/);
    expect(p.referencia.entidade).toBeTruthy();
    avancarSegundos(230);
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('PAGO');
    const depois = dados(await api.obterMinha());
    expect(new Date(depois.fim).getTime()).toBe(new Date(antes.fim).getTime() + 90 * 24 * 3600 * 1000);
  });

  it('transferência: pendente → em validação → paga', async () => {
    avancarSegundos(300);
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'TRANSFERENCIA' }));
    expect(p.transferencia.descricao).toMatch(/^DEEKO-\d{6}$/);
    avancarSegundos(400); // sem comprovativo não avança
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('PENDENTE');
    await expect(api.enviarComprovativo(p.id, { numeroOperacao: '1' })).rejects.toMatchObject({ response: { status: 422 } });
    const enviado = dados(await api.enviarComprovativo(p.id, { numeroOperacao: '123456' }));
    expect(enviado.estado).toBe('PENDENTE'); // «em validação» = PENDENTE + comprovativo por decidir
    expect(enviado.comprovativo.estado).toBe('EM_ANALISE');
    await expect(api.cancelarPagamento(p.id)).rejects.toMatchObject({ response: { status: 409 } }); // em validação já não se cancela
    avancarSegundos(415);
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('PAGO');
  });

  it('cancelar só funciona em pagamentos por pagar', async () => {
    avancarSegundos(500);
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'REFERENCIA' }));
    expect(dados(await api.cancelarPagamento(p.id)).estado).toBe('CANCELADO');
    await expect(api.cancelarPagamento(p.id)).rejects.toMatchObject({ response: { status: 409 } });
  });

  it('número terminado em 99 nunca é aprovado: acaba por expirar', async () => {
    avancarSegundos(2000);
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456799' }));
    avancarSegundos(2005);
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('PENDENTE');
    avancarSegundos(2700); // passou os 10 min
    expect(dados(await api.obterPagamento(p.id)).estado).toBe('EXPIRADO');
  });

  it('reembolso: pedido dentro do prazo fica «solicitado»; só uma vez', async () => {
    avancarSegundos(2800);
    const p = dados(await api.criarPagamento({ planoId: 'mensal', metodo: 'MULTICAIXA_EXPRESS', telefone: '923456701' }));
    await expect(api.pedirReembolso(p.id, { motivo: 'Engano meu' })).rejects.toMatchObject({ response: { status: 409 } }); // ainda por pagar
    avancarSegundos(2810);
    expect(dados(await api.verificarPagamento(p.id)).estado).toBe('PAGO');
    await expect(api.pedirReembolso(p.id, { motivo: 'x' })).rejects.toMatchObject({ response: { status: 422 } });
    expect(dados(await api.pedirReembolso(p.id, { motivo: 'Engano meu' })).reembolso.estado).toBe('SOLICITADO');
    await expect(api.pedirReembolso(p.id, { motivo: 'Outra vez' })).rejects.toMatchObject({ response: { status: 409 } });
  });
});
