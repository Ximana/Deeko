import {
  adicionarDias, diasRestantes, estadoEfectivo, estadoFinal, formatarKz, formatarReferencia, mensagemErro, normalizarPlano,
  normalizarTelefone, pagamentoEmCurso, podePedirReembolso, poupancaPercentual, precoMensal, rotuloEstado, subscricaoEstaActiva, telefoneValido,
} from '../src/utils/subscricao';

const planos = [
  { id: 'mensal', nome: 'Mensal', duracaoDias: 30, preco: 1500 },
  { id: 'trimestral', nome: 'Trimestral', duracaoDias: 90, preco: 4000 },
  { id: 'anual', nome: 'Anual', duracaoDias: 365, preco: 14000 },
];

describe('telefone (Multicaixa Express)', () => {
  it('aceita móveis angolanos com ou sem indicativo', () => {
    expect(telefoneValido('923 456 789')).toBe(true);
    expect(telefoneValido('+244 923 456 789')).toBe(true);
    expect(telefoneValido('00244923456789')).toBe(true);
  });
  it('recusa números inválidos', () => {
    expect(telefoneValido('823456789')).toBe(false);
    expect(telefoneValido('92345678')).toBe(false);
    expect(telefoneValido('')).toBe(false);
  });
  it('normaliza para 9 dígitos', () => {
    expect(normalizarTelefone('+244 923-456-789')).toBe('923456789');
  });
});

describe('formatação', () => {
  it('formata kwanzas', () => {
    expect(formatarKz(1500)).toBe('1\u00A0500\u00A0Kz');
    expect(formatarKz(14000)).toBe('14\u00A0000\u00A0Kz');
    expect(formatarKz(0)).toBe('0\u00A0Kz');
  });
  it('agrupa a referência de 3 em 3', () => {
    expect(formatarReferencia('123456789')).toBe('123 456 789');
  });
});

describe('planos', () => {
  it('calcula poupança face ao plano mais curto', () => {
    expect(poupancaPercentual(planos[0], planos)).toBe(0);
    expect(poupancaPercentual(planos[1], planos)).toBe(11);
    expect(poupancaPercentual(planos[2], planos)).toBe(23);
    expect(precoMensal(planos[1])).toBeCloseTo(1333.33, 1);
  });
  it('rejeita planos inválidos vindos da API', () => {
    expect(normalizarPlano({ id: 'x', preco: 'abc', duracaoDias: 30 })).toBeNull();
    expect(normalizarPlano({ id: 'x', valor: '2000', dias: 30 })).toEqual({ id: 'x', nome: 'x', preco: 2000, duracaoDias: 30 });
  });
});

describe('estados', () => {
  const agora = new Date('2026-10-07T12:00:00Z').getTime();
  it('subscrição activa só até ao fim', () => {
    expect(subscricaoEstaActiva({ estado: 'ACTIVA', fim: '2026-10-08T00:00:00Z' }, agora)).toBe(true);
    expect(subscricaoEstaActiva({ estado: 'ACTIVA', fim: '2026-10-06T00:00:00Z' }, agora)).toBe(false);
    expect(subscricaoEstaActiva({ estado: 'EXPIRADA', fim: '2026-12-01T00:00:00Z' }, agora)).toBe(false);
    expect(subscricaoEstaActiva(null, agora)).toBe(false);
  });
  it('conta dias restantes por excesso', () => {
    expect(diasRestantes('2026-10-08T00:00:00Z', agora)).toBe(1);
    expect(diasRestantes('2026-10-17T12:00:00Z', agora)).toBe(10);
    expect(diasRestantes('2026-10-01T12:00:00Z', agora)).toBe(0);
  });
  it('soma dias', () => {
    expect(adicionarDias('2026-10-07T00:00:00.000Z', 30)).toBe('2026-11-06T00:00:00.000Z');
  });
  it('pagamento pendente passado o prazo conta como expirado', () => {
    const p = { estado: 'PENDENTE', expiraEm: '2026-10-07T11:00:00Z' };
    expect(pagamentoEmCurso(p, agora)).toBe(false);
    expect(estadoEfectivo(p, agora)).toBe('EXPIRADO');
  });
  it('pagamento em validação (comprovativo por decidir) não expira e mostra-se como «em validação»', () => {
    const p = { estado: 'PENDENTE', comprovativo: { estado: 'EM_ANALISE' }, expiraEm: '2026-10-01T00:00:00Z' };
    expect(pagamentoEmCurso(p, agora)).toBe(true);
    expect(estadoEfectivo(p, agora)).toBe('EM_ANALISE');
    // Comprovativo rejeitado: volta a ser «por pagar» e já conta o prazo.
    const rejeitado = { ...p, comprovativo: { estado: 'REJEITADO' } };
    expect(pagamentoEmCurso(rejeitado, agora)).toBe(false);
    expect(estadoEfectivo(rejeitado, agora)).toBe('EXPIRADO');
  });
  it('os cinco estados do servidor: finais e rótulos', () => {
    for (const e of ['PAGO', 'RECUSADO', 'EXPIRADO', 'CANCELADO']) expect(estadoFinal(e)).toBe(true);
    expect(estadoFinal('PENDENTE')).toBe(false);
    expect(estadoFinal('EM_ANALISE')).toBe(false);
    expect(estadoFinal('FALHADO')).toBe(false); // estado antigo, já não existe
    expect(rotuloEstado('RECUSADO')).toBe('Recusado');
  });
  it('reembolso: o utilizador pede até 7 dias depois de pagar, uma só vez', () => {
    const pago = { estado: 'PAGO', pagoEm: '2026-10-05T12:00:00Z' };
    expect(podePedirReembolso(pago, agora)).toBe(true);
    expect(podePedirReembolso({ ...pago, pagoEm: '2026-09-29T11:00:00Z' }, agora)).toBe(false);
    expect(podePedirReembolso({ ...pago, reembolso: { estado: 'SOLICITADO' } }, agora)).toBe(false);
    expect(podePedirReembolso({ estado: 'PENDENTE' }, agora)).toBe(false);
  });
  it('erros: o servidor explica em português; sem rede é traduzido', () => {
    expect(mensagemErro({ code: 'app/servidor', message: 'Este plano já não está disponível.' })).toBe('Este plano já não está disponível.');
    expect(mensagemErro({ code: 'functions/unavailable', message: 'UNAVAILABLE' })).toMatch(/Sem ligação/);
    expect(mensagemErro(new Error('x'), 'Padrão')).toBe('Padrão');
  });
  it('pagamento pago não está em curso', () => {
    expect(pagamentoEmCurso({ estado: 'PAGO' }, agora)).toBe(false);
  });
});
