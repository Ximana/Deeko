/** Fase 4 - níveis por QUILÓMETROS (nunca por pontos) e leitura da sequência de dias. */
import { NIVEIS, obterNivel, calcularNivelUtilizador } from '../src/utils/niveis';
import { diaDe, diasSeguidosActuais, diasSeguidosSeConcluirAgora } from '../src/utils/consistencia';

describe('níveis por quilómetros', () => {
  it('os limiares estão por ordem crescente e começam em 0 km', () => {
    expect(NIVEIS[0].kmMinimos).toBe(0);
    NIVEIS.slice(1).forEach((n, i) => expect(n.kmMinimos).toBeGreaterThan(NIVEIS[i].kmMinimos));
    expect(NIVEIS.every(n => n.pontuacaoMinima === undefined)).toBe(true); // já não há níveis por pontos
  });

  it.each([
    [0, 'Monami'], [49.9, 'Monami'], [50, 'Kota'], [149.9, 'Kota'], [150, 'Mau'],
    [400, 'Duro'], [900, 'Extremamente duro'], [1999, 'Extremamente duro'], [2000, 'Casca grossa'], [50000, 'Casca grossa'],
  ])('%s km -> %s', (km, nome) => {
    expect(obterNivel(km).nome).toBe(nome);
  });

  it('progresso e quilómetros que faltam para o seguinte', () => {
    const n = obterNivel(100); // Kota (50) -> Mau (150): a meio
    expect(n.progresso).toBeCloseTo(0.5);
    expect(n.kmParaProximo).toBe(50);
    expect(n.proximo.nome).toBe('Mau');
    const topo = obterNivel(3000);
    expect(topo.proximo).toBeNull();
    expect(topo.progresso).toBe(1);
    expect(topo.kmParaProximo).toBe(0);
  });

  it('o NÍVEL ignora os pontos: gastar pontos nunca faz descer, ganhar pontos não faz subir', () => {
    const base = { distanciaTotalKm: 160, totalActividades: 4, diasConsistentesSeguidos: 30, desafiosConcluidos: 9 };
    expect(calcularNivelUtilizador({ ...base, saldoPontos: 100000 }).nome).toBe('Mau');
    expect(calcularNivelUtilizador({ ...base, saldoPontos: 0 }).nome).toBe('Mau'); // gastou tudo
    // Muitas actividades, dias seguidos e pontos mas poucos km: continua em baixo.
    expect(calcularNivelUtilizador({ saldoPontos: 50000, totalActividades: 500, diasConsistentesSeguidos: 365, desafiosConcluidos: 99, distanciaTotalKm: 10 }).nome).toBe('Monami');
  });

  it('dados em falta ou inválidos não rebentam', () => {
    for (const v of [undefined, null, NaN, -5, '120', Infinity]) expect(obterNivel(v).nome).toBe('Monami');
    expect(calcularNivelUtilizador(null).nome).toBe('Monami');
    expect(calcularNivelUtilizador({}).nome).toBe('Monami');
  });
});

describe('sequência de dias (fuso de Angola)', () => {
  const T = Date.UTC(2026, 9, 29, 12, 0, 0); // 13:00 em Luanda

  it('o dia é o de Angola (UTC+1): 23:30 UTC já é o dia seguinte', () => {
    expect(diaDe(Date.UTC(2026, 9, 29, 22, 59))).toBe('2026-10-29');
    expect(diaDe(Date.UTC(2026, 9, 29, 23, 0))).toBe('2026-10-30');
  });

  it('a sequência está viva hoje e ontem; depois disso acabou', () => {
    const u = d => ({ diasConsistentesSeguidos: 5, ultimoDiaActividade: d });
    expect(diasSeguidosActuais(u('2026-10-29'), T)).toBe(5);
    expect(diasSeguidosActuais(u('2026-10-28'), T)).toBe(5);
    expect(diasSeguidosActuais(u('2026-10-27'), T)).toBe(0);
    expect(diasSeguidosActuais({}, T)).toBe(0);
    expect(diasSeguidosActuais(null, T)).toBe(0);
  });

  it('sequência que ficaria ao concluir agora (para a estimativa)', () => {
    const u = d => ({ diasConsistentesSeguidos: 5, ultimoDiaActividade: d });
    expect(diasSeguidosSeConcluirAgora(u('2026-10-29'), T)).toBe(5); // já houve hoje
    expect(diasSeguidosSeConcluirAgora(u('2026-10-28'), T)).toBe(6);
    expect(diasSeguidosSeConcluirAgora(u('2026-10-20'), T)).toBe(1);
    expect(diasSeguidosSeConcluirAgora({}, T)).toBe(1);
  });
});
