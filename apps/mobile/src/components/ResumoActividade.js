import React, { useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, TextInput, useWindowDimensions } from 'react-native';
import Text from './Texto';
import Botao from './Botao';
import Icone from './Icone';
import MapaPercurso from './MapaPercurso';
import TabelaSplits from './TabelaSplits';
import AvisoFraude from './AvisoFraude';
import FolhaExportarActividade from './FolhaExportarActividade';
import InterruptorMarca from './InterruptorMarca';
import SeletorVisibilidade from './SeletorVisibilidade';
import { espacamento, tipografia } from '../theme';
import { estiloFolha } from '../theme/folha';
import { useTema } from '../context/ContextoTema';
import { formatarTempo, formatarDistancia, formatarPaceCurto, regiaoDoPercurso } from '../utils/formatosActividade';

const dec = n => n.toFixed(1).replace('.', ',');

/**
 * Resumo de uma actividade: mapa do percurso em cima e, por baixo, uma folha
 * com título, pontos, estatísticas, parciais e (opcional) um botão de acção.
 *
 * É o MESMO ecrã em dois sítios, para terem exactamente o mesmo design:
 *   - fase "Actividade concluída" de "Pra cima deles" (botão "Concluir");
 *   - detalhe de actividades antigas (botão "Partilhar").
 *
 * `percurso`: pontos GPS ([{ latitude, longitude }]) ou null/[] quando não há
 *   percurso registado (mostra o aviso em vez do mapa).
 * `estadoSync`: 'PENDENTE' | 'REJEITADA' | null - mostra, sob os pontos, que a actividade
 *   ainda só está neste telemóvel (Fase 3: guardar primeiro, sincronizar depois).
 * `pontosEstimados`: true enquanto o servidor ainda não validou a actividade - o valor mostrado
 *   é uma ESTIMATIVA do telemóvel; o oficial (que pode ser diferente) chega com a validação (Fase 4).
 * `mostrarSplits`: permite esconder a tabela de parciais (opção "Segmentação").
 * Os valores opcionais (`velocidadeMediaKmH`, `calorias`...) só aparecem se existirem.
 * `publicacao` (Fase 7, só ao concluir): { activo, onMudarActivo, visibilidade, onMudarVisibilidade, bloqueado,
 *   legenda, onMudarLegenda } - "publicar no feed", quem pode ver e uma legenda opcional. Sem esta prop não aparece.
 */
export default function ResumoActividade({
  tipo,
  data,
  titulo,
  subtitulo,
  pontosGanhos,
  patrocinada = false,
  pontosEstimados = false,
  estadoSync = null,
  distanciaKm,
  segundos,
  velocidadeMediaKmH,
  velocidadeMaximaKmH,
  calorias,
  elevacaoGanhoM,
  frequenciaCardiacaMedia,
  splits = [],
  mostrarSplits = true,
  percurso,
  valida = true,
  motivosFraude = [],
  acaoTitulo,
  acaoVariante,
  onAcao,
  publicacao = null,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { height: alturaEcra } = useWindowDimensions();

  const [exportarAberto, setExportarAberto] = useState(false);
  const temPercurso = percurso?.length > 1;

  const estatisticas = [
    { label: 'Distância (km)', valor: formatarDistancia(distanciaKm) },
    { label: 'Tempo', valor: formatarTempo(segundos) },
    { label: 'Pace (min/km)', valor: formatarPaceCurto(segundos, distanciaKm) },
    velocidadeMediaKmH != null && { label: 'Vel. média (km/h)', valor: dec(velocidadeMediaKmH) },
    velocidadeMaximaKmH != null && { label: 'Vel. máxima (km/h)', valor: dec(velocidadeMaximaKmH) },
    calorias != null && { label: 'Calorias (kcal)', valor: String(calorias) },
    elevacaoGanhoM != null && { label: 'Elevação (m)', valor: String(elevacaoGanhoM) },
    frequenciaCardiacaMedia != null && { label: 'FC média (bpm)', valor: String(frequenciaCardiacaMedia) },
  ].filter(Boolean);

  return (
    <View style={styles.raiz}>
      {temPercurso ? (
        <MapaPercurso coordenadas={percurso} regiaoInicial={regiaoDoPercurso(percurso)} style={styles.mapa} />
      ) : (
        <View style={[styles.mapa, styles.semPercurso]}>
          <Text style={[tipografia.bodySmall, styles.semPercursoTexto]}>
            Sem percurso registado. Verifica se a localização estava activa durante a actividade.
          </Text>
        </View>
      )}

      <View style={[styles.folha, { maxHeight: alturaEcra * 0.55 }]}>
        <ScrollView contentContainerStyle={styles.conteudo} showsVerticalScrollIndicator={false}>
          <Text style={[tipografia.h2, styles.centrado]}>{titulo}</Text>
          {subtitulo ? <Text style={[tipografia.bodySmall, styles.subtitulo]}>{subtitulo}</Text> : null}
          <Text style={[tipografia.bodySmall, styles.pontos]}>
            +{pontosGanhos ?? 0} pontos{pontosEstimados ? ' (estimados · a validar)' : ''}
          </Text>
          {patrocinada ? <Text style={[tipografia.caption, styles.centrado, styles.subtitulo]}>Actividade patrocinada · bónus incluído</Text> : null}
          {estadoSync ? (
            <Text style={[tipografia.caption, styles.estadoSync]}>
              {estadoSync === 'REJEITADA'
                ? 'Guardada neste telemóvel · o servidor não a aceitou'
                : 'Guardada neste telemóvel · a sincronizar quando houver rede'}
            </Text>
          ) : null}

          {!valida ? <AvisoFraude motivos={motivosFraude} style={{ marginBottom: espacamento.md }} /> : null}

          <View style={styles.grelha}>
            {estatisticas.map(item => (
              <View key={item.label} style={styles.celula}>
                <Text style={[tipografia.h3, styles.valor]}>{item.valor}</Text>
                <Text style={[tipografia.caption, styles.rotulo]}>{item.label}</Text>
              </View>
            ))}
          </View>

          {mostrarSplits && splits.length ? <TabelaSplits splits={splits} style={{ marginTop: espacamento.sm }} /> : null}
        </ScrollView>

        <View style={styles.accoes}>
          {publicacao ? (
            <View style={styles.publicar}>
              <View style={styles.publicarLinha}>
                <Text style={[tipografia.bodySmall, { color: cores.textPrimary, flex: 1 }]}>Publicar no feed</Text>
                <InterruptorMarca valor={publicacao.activo} onChange={publicacao.onMudarActivo} accessibilityLabel="Publicar no feed" />
              </View>
              {publicacao.activo ? (
                <>
                  <SeletorVisibilidade valor={publicacao.visibilidade} onMudar={publicacao.onMudarVisibilidade} bloqueado={publicacao.bloqueado} />
                  <TextInput
                    value={publicacao.legenda}
                    onChangeText={publicacao.onMudarLegenda}
                    placeholder="Escreve algo sobre a actividade (opcional)"
                    placeholderTextColor={cores.textMuted}
                    maxLength={500}
                    multiline
                    style={[tipografia.bodySmall, styles.legenda]}
                    accessibilityLabel="Legenda da publicação"
                  />
                </>
              ) : null}
            </View>
          ) : null}
          <Botao
            title="Partilhar"
            variant="ghost"
            onPress={() => setExportarAberto(true)}
            icon={<Icone name="share-2" size={16} color={cores.primaryText} />}
            style={acaoTitulo ? { marginBottom: espacamento.xs } : undefined}
          />
          {acaoTitulo ? <Botao title={acaoTitulo} variant={acaoVariante} onPress={onAcao} /> : null}
        </View>
      </View>

      <FolhaExportarActividade
        visivel={exportarAberto}
        onFechar={() => setExportarAberto(false)}
        distanciaKm={distanciaKm}
        segundos={segundos}
        percurso={percurso}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { flex: 1 },
  mapa: { flex: 1, borderRadius: 0 },
  semPercurso: { justifyContent: 'center', backgroundColor: cores.surfaceAlt, paddingHorizontal: espacamento.xl },
  semPercursoTexto: { textAlign: 'center', color: cores.textMuted },
  // Mesmo estilo das folhas de "Explorar" e "Pra cima deles" (theme/folha.js).
  folha: { ...estiloFolha(cores) },
  conteudo: { paddingHorizontal: espacamento.xl, paddingTop: espacamento.lg, paddingBottom: espacamento.lg },
  centrado: { textAlign: 'center' },
  subtitulo: { textAlign: 'center', color: cores.textSecondary, marginTop: 2 },
  estadoSync: { textAlign: 'center', color: cores.textSecondary, marginBottom: espacamento.md },
  pontos: { textAlign: 'center', color: cores.textSecondary, marginTop: 2, marginBottom: espacamento.md },
  grelha: { flexDirection: 'row', flexWrap: 'wrap' },
  celula: { width: '50%', paddingVertical: espacamento.sm },
  valor: { color: cores.textPrimary },
  rotulo: { color: cores.textSecondary, marginTop: 1 },
  accoes: { paddingHorizontal: espacamento.xl, paddingTop: espacamento.sm, paddingBottom: espacamento.md },
  publicar: { marginBottom: espacamento.sm, rowGap: espacamento.sm },
  publicarLinha: { flexDirection: 'row', alignItems: 'center' },
  legenda: { backgroundColor: cores.surfaceAlt, color: cores.textPrimary, borderRadius: 12, paddingHorizontal: espacamento.md, paddingVertical: 8, minHeight: 40, maxHeight: 80 },
});