/**
 * Verificação anti-fraude de uma actividade acabada de concluir - lado da APP.
 *
 * Desde a Fase 4 isto é só uma PRÉ-VISUALIZAÇÃO: dá feedback imediato ("actividade
 * sinalizada") enquanto o servidor não responde. Quem decide é a Cloud Function
 * `aoCriarActividade` (functions/pontuacao/fraude.js), que repete estas verificações com o
 * percurso bruto guardado no Firestore e ainda faz outras que o telemóvel não consegue
 * (coerência do percurso, duplicadas e sobreposições entre actividades). Um telemóvel
 * alterado pode mentir aqui à vontade - não ganha nada com isso. As duas cópias são
 * mantidas iguais por `__tests__/paridadeServidor.test.js`.
 *
 *   ACTIVIDADE → VERIFICAÇÃO DE FRAUDE → VÁLIDA? → SIM: pontua / NÃO: sinaliza
 *
 * Isto é uma SEGUNDA camada de defesa, distinta do filtro em tempo real `pontoAceitavel`
 * (utils/geolocalizacao.js), que descarta ponto a ponto durante a gravação.
 */
import { distanciaEntrePontos, velocidadeKmH, VELOCIDADE_MAXIMA_KMH } from './geolocalizacao';

// Motivos possíveis - os mesmos nomes usados na UI (ver LABEL_MOTIVO_FRAUDE
// em EcraResumoActividade.js / EcraDetalheActividade.js) e os que o
// backend deverá devolver quando a mesma verificação for repetida lá.
export const MOTIVO_FRAUDE = {
  VELOCIDADE_IMPOSSIVEL: 'velocidade_impossivel',
  GPS_INCONSISTENTE: 'gps_inconsistente',
  DISTANCIA_INCOMPATIVEL: 'distancia_incompativel',
  TELETRANSPORTE: 'teletransporte',
  FAKE_GPS: 'fake_gps',
  ACTIVIDADE_DUPLICADA: 'actividade_duplicada',
  MANIPULACAO_FICHEIRO: 'manipulacao_ficheiro',
  PADRAO_ANORMAL: 'padrao_anormal',
  // Decididos só pelo servidor (a app nunca os produz, mas tem de os saber mostrar):
  SOBREPOSICAO_TEMPORAL: 'sobreposicao_temporal', // duas actividades ao mesmo tempo
  REVISAO_ADMINISTRADOR: 'revisao_administrador', // rejeitada à mão num recurso
};

// Um único salto entre dois pontos consecutivos maior do que isto é
// tratado como "teletransporte" (localização a saltar de sítio em vez de
// se mover continuamente) - distinto de uma velocidade sustentada alta,
// que é apanhada pela regra de velocidade impossível.
const DISTANCIA_TELETRANSPORTE_KM = 1;
const TEMPO_MAX_TELETRANSPORTE_SEG = 8;

// Se mais desta fracção dos pontos recebidos do GPS durante a actividade
// tiverem sido rejeitados pelo filtro em tempo real (precisão fraca,
// saltos de velocidade), o GPS foi inconsistente demais para confiar no
// percurso - mesmo que, no fim, a distância pareça plausível.
const FRACCAO_MAXIMA_PONTOS_REJEITADOS = 0.5;

// Tolerância para considerar duas actividades "a mesma" (duplicada):
// mesmo tipo, distância e duração muito parecidas, começadas a poucos
// minutos uma da outra - o padrão de repetir a mesma corrida gravada de
// propósito para ganhar pontos a dobrar.
const TOLERANCIA_DISTANCIA_KM = 0.05;
const TOLERANCIA_DURACAO_MIN = 1;
const JANELA_DUPLICADO_MIN = 15;

// Uma actividade "perfeita demais" (velocidade quase constante ponto a
// ponto, sem a variação natural de passo/tráfego/relevo) ao longo de uma
// distância longa é um sinal de padrão sintético (ex.: rota gerada por
// software) - não prova fraude sozinho, mas soma-se aos outros sinais.
const DISTANCIA_MINIMA_PARA_PADRAO_KM = 3;
const VARIACAO_MINIMA_VELOCIDADE_COEFICIENTE = 0.03;

function desvioPadrao(valores) {
  if (valores.length < 2) return 0;
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  const variancia = valores.reduce((a, v) => a + (v - media) ** 2, 0) / valores.length;
  return { desvio: Math.sqrt(variancia), media };
}

/**
 * @param {object} params
 * @param {Array} params.pontos - percurso gravado (com timestamp)
 * @param {string} params.tipo - CORRIDA | CICLISMO | CAMINHADA
 * @param {number} params.distanciaKm - distância total já calculada
 * @param {number} params.duracaoMin - duração total já calculada
 * @param {number} params.totalPontosRecebidos - contador do contexto (inclui rejeitados)
 * @param {number} params.totalPontosFicticios - pontos vindos de "fake GPS" (ver ContextoActividadeEmCurso)
 * @param {Array} params.historicoRecente - últimas actividades guardadas, para checar duplicados
 * @param {number} [params.agoraMs] - relógio (para testes)
 * @returns {{valida: boolean, motivos: string[]}}
 */
export function verificarFraude({
  pontos = [],
  tipo,
  distanciaKm,
  duracaoMin,
  totalPontosRecebidos = pontos.length,
  totalPontosFicticios = 0,
  historicoRecente = [],
  agoraMs = Date.now(),
}) {
  const motivos = new Set();

  // 1) Fake GPS - qualquer ponto confirmado como simulado já chega,
  // não há ambiguidade a dar benefício da dúvida (ver geolocalizacao.js).
  if (totalPontosFicticios > 0) {
    motivos.add(MOTIVO_FRAUDE.FAKE_GPS);
  }

  // 2) GPS inconsistente - muitos pontos rejeitados pelo filtro em tempo
  // real, em proporção ao total recebido.
  if (totalPontosRecebidos > 0) {
    const fraccaoRejeitados = 1 - pontos.length / totalPontosRecebidos;
    if (fraccaoRejeitados > FRACCAO_MAXIMA_PONTOS_REJEITADOS) {
      motivos.add(MOTIVO_FRAUDE.GPS_INCONSISTENTE);
    }
  }

  // 3) Velocidade impossível (verificação agregada, além da já feita
  // ponto a ponto) - cobre o caso de a duração/distância guardadas terem
  // sido manipuladas depois de o percurso já estar filtrado.
  const limiteVelocidade = VELOCIDADE_MAXIMA_KMH[tipo] ?? VELOCIDADE_MAXIMA_KMH.CICLISMO;
  const velocidadeMediaGeral = duracaoMin > 0 ? distanciaKm / (duracaoMin / 60) : 0;
  if (velocidadeMediaGeral > limiteVelocidade) {
    motivos.add(MOTIVO_FRAUDE.VELOCIDADE_IMPOSSIVEL);
  }

  // 4) Distância incompatível com o tempo - mesmo sem violar o limite de
  // velocidade médio, uma actividade demasiado curta para a distância
  // reclamada (ex.: relógio do sistema alterado a meio) é suspeita.
  const DURACAO_MINIMA_POR_KM_MIN = { CORRIDA: 2, CAMINHADA: 5, CICLISMO: 1 };
  const duracaoMinimaEsperada = distanciaKm * (DURACAO_MINIMA_POR_KM_MIN[tipo] ?? 1);
  if (distanciaKm > 0.3 && duracaoMin < duracaoMinimaEsperada * 0.5) {
    motivos.add(MOTIVO_FRAUDE.DISTANCIA_INCOMPATIVEL);
  }

  // 5) Teletransporte - um único salto grande entre dois pontos
  // consecutivos, num intervalo de tempo curto.
  for (let i = 1; i < pontos.length; i += 1) {
    const a = pontos[i - 1];
    const b = pontos[i];
    if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
    const segundos = (b.timestamp - a.timestamp) / 1000;
    if (segundos <= 0 || segundos > TEMPO_MAX_TELETRANSPORTE_SEG) continue;
    if (distanciaEntrePontos(a, b) > DISTANCIA_TELETRANSPORTE_KM) {
      motivos.add(MOTIVO_FRAUDE.TELETRANSPORTE);
      break;
    }
  }

  // 6) Padrão anormal - velocidade demasiado constante numa distância
  // longa (pouca variação natural, típico de percurso gerado por
  // software em vez de uma pessoa a mover-se).
  if (distanciaKm >= DISTANCIA_MINIMA_PARA_PADRAO_KM && pontos.length >= 20) {
    const velocidades = [];
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      if (typeof a.timestamp !== 'number' || typeof b.timestamp !== 'number') continue;
      const v = velocidadeKmH(a, b);
      if (Number.isFinite(v) && v > 0) velocidades.push(v);
    }
    if (velocidades.length >= 15) {
      const { desvio, media } = desvioPadrao(velocidades);
      const coeficiente = media > 0 ? desvio / media : 0;
      if (coeficiente < VARIACAO_MINIMA_VELOCIDADE_COEFICIENTE) {
        motivos.add(MOTIVO_FRAUDE.PADRAO_ANORMAL);
      }
    }
  }

  // 7) Actividade duplicada - mesmo tipo/distância/duração de uma
  // actividade muito recente (repetir/reenviar o mesmo registo).
  const duplicada = historicoRecente.some(anterior => {
    if (anterior.tipo !== tipo) return false;
    const minutosDesde = (agoraMs - new Date(anterior.data).getTime()) / 60000;
    if (minutosDesde < 0 || minutosDesde > JANELA_DUPLICADO_MIN) return false;
    const mesmaDistancia = Math.abs((anterior.distanciaKm ?? -999) - distanciaKm) <= TOLERANCIA_DISTANCIA_KM;
    const mesmaDuracao = Math.abs((anterior.duracaoMin ?? -999) - duracaoMin) <= TOLERANCIA_DURACAO_MIN;
    return mesmaDistancia && mesmaDuracao;
  });
  if (duplicada) {
    motivos.add(MOTIVO_FRAUDE.ACTIVIDADE_DUPLICADA);
  }

  // 8) Manipulação de ficheiros - nota: um telemóvel com acesso root/jailbreak
  // pode editar directamente o AsyncStorage local, incluindo o próprio
  // resultado desta verificação. A única checagem fiável que o cliente
  // consegue fazer é confirmar que a distância guardada corresponde à
  // distância recalculada a partir do percurso bruto; tudo o resto (ex.:
  // detectar um AsyncStorage editado à mão) exige de facto validação no
  // servidor, que deve sempre recalcular a partir do percurso, nunca
  // confiar nos totais que o cliente envia.
  if (pontos.length > 1) {
    let distanciaRecalculada = 0;
    for (let i = 1; i < pontos.length; i += 1) {
      distanciaRecalculada += distanciaEntrePontos(pontos[i - 1], pontos[i]);
    }
    if (Math.abs(distanciaRecalculada - distanciaKm) > Math.max(0.1, distanciaKm * 0.15)) {
      motivos.add(MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO);
    }
  }

  // "Padrão anormal" é, de propósito, um sinal fraco (ver comentário
  // acima da regra 6): sozinho, não chega para invalidar a actividade -
  // só reforça a suspeita quando aparece ao lado de outro motivo mais
  // concreto. Sem isto, uma pessoa a correr com um ritmo genuinamente
  // muito constante (ex.: numa passadeira) seria injustamente penalizada.
  const outrosMotivos = new Set(motivos);
  outrosMotivos.delete(MOTIVO_FRAUDE.PADRAO_ANORMAL);

  return { valida: outrosMotivos.size === 0, motivos: Array.from(motivos) };
}

export default { verificarFraude, MOTIVO_FRAUDE };
