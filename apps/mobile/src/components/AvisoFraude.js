import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { MOTIVO_FRAUDE } from '../utils/deteccaoFraude';

// Texto simples e sem jargão técnico para cada motivo - o utilizador não
// devia precisar de perceber os detalhes do algoritmo para entender o
// que se passou. A lista completa de motivos vem de utils/deteccaoFraude.js.
export const LABEL_MOTIVO = {
  [MOTIVO_FRAUDE.VELOCIDADE_IMPOSSIVEL]: 'Velocidade acima do que é fisicamente possível para este tipo de actividade',
  [MOTIVO_FRAUDE.GPS_INCONSISTENTE]: 'Sinal de GPS demasiado inconsistente durante a actividade',
  [MOTIVO_FRAUDE.DISTANCIA_INCOMPATIVEL]: 'Distância não compatível com o tempo registado',
  [MOTIVO_FRAUDE.TELETRANSPORTE]: 'A localização saltou de sítio de forma pouco natural',
  [MOTIVO_FRAUDE.FAKE_GPS]: 'Detectada localização simulada ("fake GPS")',
  [MOTIVO_FRAUDE.ACTIVIDADE_DUPLICADA]: 'Muito semelhante a uma actividade registada há pouco tempo',
  [MOTIVO_FRAUDE.MANIPULACAO_FICHEIRO]: 'Os dados guardados não correspondem ao percurso gravado',
  [MOTIVO_FRAUDE.PADRAO_ANORMAL]: 'Padrão de movimento pouco habitual ao longo do percurso',
  [MOTIVO_FRAUDE.SOBREPOSICAO_TEMPORAL]: 'Sobrepõe-se a outra actividade tua registada ao mesmo tempo',
  [MOTIVO_FRAUDE.REVISAO_ADMINISTRADOR]: 'Rejeitada após revisão pela equipa Deeko',
};

/**
 * Banner mostrado quando a actividade é sinalizada (pela verificação do telemóvel e, depois,
 * pela do servidor, que é a que vale) - não esconde o resumo, só avisa que os pontos
 * ficaram limitados à base por tempo em vez de contarem pela distância.
 */
export default function AvisoFraude({ motivos = [], style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  if (!motivos.length) return null;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.cabecalho}>
        <Icone name="alert-triangle" size={16} color={cores.warning} />
        <Text style={[tipografia.subtitle, styles.titulo]}>Actividade sinalizada para revisão</Text>
      </View>
      <Text style={[tipografia.bodySmall, styles.explicacao]}>
        Por isso, esta actividade só conta pontos pelo tempo (não pela distância) e não soma aos teus quilómetros. Se achas que é um engano, contacta o suporte. Motivos detectados:
      </Text>
      {motivos.map(motivo => (
        <View key={motivo} style={styles.linha}>
          <View style={styles.ponto} />
          <Text style={[tipografia.bodySmall, styles.linhaTexto]}>
            {LABEL_MOTIVO[motivo] ?? motivo}
          </Text>
        </View>
      ))}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: {
    backgroundColor: cores.surfaceAlt, borderRadius: raio.lg, borderWidth: 1,
    borderColor: cores.warning, padding: espacamento.md,
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center' },
  titulo: { marginLeft: espacamento.sm },
  explicacao: { color: cores.textSecondary, marginTop: espacamento.xs },
  linha: { flexDirection: 'row', alignItems: 'flex-start', marginTop: espacamento.xs },
  ponto: {
    width: 4, height: 4, borderRadius: raio.full, backgroundColor: cores.textMuted,
    marginTop: 7, marginRight: espacamento.sm,
  },
  linhaTexto: { flex: 1, color: cores.textSecondary },
});
