/**
 * Fase 4 - PARIDADE app <-> servidor.
 * A app (src/utils) e as Functions (functions/pontuacao) têm cada uma a sua cópia das regras de
 * pontuação, do anti-fraude e da sequência de dias (as Functions só levam a pasta functions/).
 * Se alguém mexer numa e esquecer a outra, este teste falha.
 */
import { calcularPontosActividade, normalizarRegras as normApp, REGRAS_PONTUACAO_OMISSAO, TIPO_TRANSACCAO as TIPOS_APP } from '../src/utils/regrasPontuacao';
import { verificarFraude as fraudeApp, MOTIVO_FRAUDE as MOTIVOS_APP } from '../src/utils/deteccaoFraude';
import { diaDe } from '../src/utils/consistencia';
import { distanciaEntrePontos, distanciaTotal } from '../src/utils/geolocalizacao';

const srv = {
  regras: require('../../../firebase/functions/pontuacao/regras'),
  fraude: require('../../../firebase/functions/pontuacao/fraude'),
  geo: require('../../../firebase/functions/pontuacao/geo'),
  consistencia: require('../../../firebase/functions/pontuacao/consistencia'),
};

describe('regras de pontuação', () => {
  it('valores por omissão idênticos', () => {
    expect(srv.regras.REGRAS_OMISSAO).toEqual(REGRAS_PONTUACAO_OMISSAO);
  });

  it('tipos de transacção idênticos', () => {
    expect(srv.regras.TIPO_TRANSACCAO).toEqual(TIPOS_APP);
  });

  it('normalizar configuração: mesmo resultado para documentos válidos, inválidos e vazios', () => {
    const docs = [
      null, {}, 'lixo', [],
      { versao: 3, pontosPorKm: { CORRIDA: 30 }, limites: { pontosMaxPorDia: 100 } },
      { versao: -1, pontosPorKm: { CORRIDA: -3, CICLISMO: 'x' }, pontosPorMinuto: 1e9, sinalizadas: { pagaTempo: 'sim' } },
      { bonusActividadePatrocinada: { multiplicador: 0.2 }, pontosPorConsistencia: { diasSeguidosMinimo: 0, pontos: 5 } },
      { sinalizadas: { pagaTempo: false }, limites: { minutosMaxPorActividade: 10 } },
    ];
    docs.forEach(d => expect(srv.regras.normalizarRegras(d).regras).toEqual(normApp(d)));
  });

  it('cálculo de pontos: mesmos totais e mesmas linhas, em muitas combinações', () => {
    const regrasVariadas = [REGRAS_PONTUACAO_OMISSAO, normApp({ pontosPorKm: { CORRIDA: 33 }, sinalizadas: { pagaTempo: false } }), normApp({ limites: { pontosMaxPorDia: 120, minutosMaxPorActividade: 20 } })];
    let n = 0;
    regrasVariadas.forEach(regras => {
      ['CORRIDA', 'CICLISMO', 'CAMINHADA', 'OUTRO'].forEach(tipo => {
        [0, 0.4, 5.37, 42.2, 300].forEach(distanciaKm => {
          [1, 30, 95, 1000].forEach(duracaoMin => {
            [true, false].forEach(valida => {
              [0, 2, 3, 10].forEach(dias => {
                [true, false].forEach(patrocinada => {
                  const p = { tipo, distanciaKm, duracaoMin, valida, diasConsistentesSeguidos: dias, patrocinada, primeiraDoDia: dias !== 2, pontosJaHoje: dias * 11, regras };
                  expect(srv.regras.calcularPontos(p)).toEqual(calcularPontosActividade(p));
                  n += 1;
                });
              });
            });
          });
        });
      });
    });
    expect(n).toBeGreaterThan(1000);
  });

  it('sanidade: uma corrida válida de 5 km em 30 min = 5×20 + 30 + 5 = 135', () => {
    const r = calcularPontosActividade({ tipo: 'CORRIDA', distanciaKm: 5, duracaoMin: 30, valida: true });
    expect(r.total).toBe(135);
    expect(calcularPontosActividade({ tipo: 'CORRIDA', distanciaKm: 5, duracaoMin: 30, valida: false }).total).toBe(30);
  });
});

describe('geografia', () => {
  it('distâncias idênticas', () => {
    const pts = [{ latitude: -8.8137, longitude: 13.2302 }, { latitude: -8.82, longitude: 13.24 }, { latitude: -8.9, longitude: 13.3 }];
    expect(srv.geo.distanciaEntrePontos(pts[0], pts[1])).toBeCloseTo(distanciaEntrePontos(pts[0], pts[1]), 12);
    expect(srv.geo.distanciaTotal(pts)).toBeCloseTo(distanciaTotal(pts), 12);
    expect(srv.geo.VELOCIDADE_MAXIMA_KMH).toEqual({ CORRIDA: 30, CAMINHADA: 15, CICLISMO: 80 });
  });
});

describe('anti-fraude', () => {
  const T = Date.UTC(2026, 9, 29, 7, 0, 0);
  const rota = (n, passoM, intervaloSeg, salto = null) => Array.from({ length: n }, (_, i) => ({
    latitude: -8.8137 + (i * passoM) / 111190 + (salto && i >= salto.em ? salto.graus : 0),
    longitude: 13.2302 + Math.sin(i / 3) * 0.00001,
    timestamp: T + i * intervaloSeg * 1000,
  }));

  const cenarios = {
    honesta: { pontos: rota(360, 14, 5), tipo: 'CORRIDA', distanciaKm: 5, duracaoMin: 30 },
    velocidade: { pontos: rota(360, 14, 5), tipo: 'CORRIDA', distanciaKm: 25, duracaoMin: 30 },
    teletransporte: { pontos: rota(360, 14, 5, { em: 100, graus: 0.05 }), tipo: 'CORRIDA', distanciaKm: 10.5, duracaoMin: 30 },
    fakeGps: { pontos: rota(360, 14, 5), tipo: 'CORRIDA', distanciaKm: 5, duracaoMin: 30, totalPontosFicticios: 4 },
    gpsInconsistente: { pontos: rota(360, 14, 5), tipo: 'CORRIDA', distanciaKm: 5, duracaoMin: 30, totalPontosRecebidos: 1500 },
    manipulada: { pontos: rota(360, 14, 5), tipo: 'CORRIDA', distanciaKm: 12, duracaoMin: 90 },
    incompativel: { pontos: [], tipo: 'CICLISMO', distanciaKm: 20, duracaoMin: 5 },
    padrao: { pontos: rota(120, 14, 5), tipo: 'CORRIDA', distanciaKm: 4, duracaoMin: 24 },
    semPercurso: { pontos: [], tipo: 'CORRIDA', distanciaKm: 0, duracaoMin: 20 },
  };

  it.each(Object.keys(cenarios))('cenário "%s": mesma decisão e mesmos motivos', nome => {
    const p = cenarios[nome];
    const a = fraudeApp(p);
    const s = srv.fraude.verificarFraude(p);
    expect(s.valida).toBe(a.valida);
    expect([...s.motivos].sort()).toEqual([...a.motivos].sort());
  });

  it('duplicada (comparação com "agora"): mesma decisão', () => {
    const agoraMs = T + 3600000;
    const historicoRecente = [{ tipo: 'CORRIDA', data: new Date(agoraMs - 5 * 60000).toISOString(), distanciaKm: 5.02, duracaoMin: 30 }];
    const p = { ...cenarios.honesta, historicoRecente, agoraMs };
    expect(fraudeApp(p).motivos).toContain('actividade_duplicada');
    expect(srv.fraude.verificarFraude(p)).toEqual(fraudeApp(p));
  });

  it('os motivos conhecidos pela app incluem todos os que o servidor pode devolver (para o aviso ter texto)', () => {
    expect(Object.values(srv.fraude.MOTIVO_FRAUDE).sort()).toEqual(
      [...Object.values(MOTIVOS_APP).filter(m => m !== 'revisao_administrador')].sort(),
    );
    // Todos os motivos (incluindo `revisao_administrador`, só do servidor) têm texto no aviso.
    const { LABEL_MOTIVO } = require('../src/components/AvisoFraude');
    Object.values(MOTIVOS_APP).forEach(m => expect(typeof LABEL_MOTIVO[m]).toBe('string'));
  });
});

describe('dias', () => {
  it('o dia de Angola é calculado da mesma forma', () => {
    for (let h = 0; h < 48; h += 5) {
      const ms = Date.UTC(2026, 11, 30, h % 24, 17) + Math.floor(h / 24) * 86400000;
      expect(srv.consistencia.diaDe(ms)).toBe(diaDe(ms));
    }
  });
});
