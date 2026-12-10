import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Modal, Pressable, TextInput, Image, ScrollView, Alert, Keyboard, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Icone from './Icone';
import Botao from './Botao';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { MAX_MIDIA, escolherDaGaleria, perguntarEUsarCamara } from '../utils/midia';
import { LIMITES as LIMITES_ACTIVIDADE } from '../utils/actividadeModelo';

export const DIFICULDADES = [
  { chave: 'FACIL', rotulo: 'Fácil' },
  { chave: 'MODERADA', rotulo: 'Moderada' },
  { chave: 'DIFICIL', rotulo: 'Difícil' },
  { chave: 'MUITO_DIFICIL', rotulo: 'Muito difícil' },
];
export const DISPOSITIVOS = ['Telemóvel', 'Relógio inteligente', 'Pulseira de actividade', 'Banda cardíaca', 'Ciclocomputador'];
const MAX_DESCRICAO = 300;
const MAX_TITULO = LIMITES_ACTIVIDADE.TITULO_MAX; // 80, o mesmo limite do servidor
// Espaço mínimo entre a barra de estado e o topo da folha (quando ela cresce até ao máximo).
const MARGEM_TOPO = 8;

/**
 * Aparece ao arrastar o botão de terminar: pede, de forma FACULTATIVA, título, descrição, foto/vídeo, dispositivos usados
 * e dificuldade. `onConfirmar({ titulo, descricao, midia, dificuldade, dispositivos })` termina a actividade (também com
 * tudo vazio: "Saltar"); `onCancelar` fecha sem terminar (a actividade volta a correr). Sem título, a actividade fica com
 * o título automático (ex.: "Corrida da manhã").
 *
 * TECLADO: o Modal usa `statusBarTranslucent` + KeyboardAvoidingView "padding" (igual nas duas plataformas). A folha e a lista
 * de campos encolhem (flexShrink) para caberem por cima do teclado e a lista faz scroll até ao campo focado, por isso o campo
 * que estás a preencher nunca sai do ecrã.
 */
export default function FolhaDetalhesActividade({ visivel, aConcluir = false, onConfirmar, onCancelar }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [midia, setMidia] = useState([]);
  const [dificuldade, setDificuldade] = useState(null);
  const [dispositivos, setDispositivos] = useState([]);

  // ----- teclado -----
  // O layout NÃO depende de medir o teclado: a janela do Modal é "translúcida" (statusBarTranslucent), por isso o Android
  // não a redimensiona sozinho e o KeyboardAvoidingView (padding) levanta a folha de forma igual em Android e iOS. A folha
  // tem `flexShrink: 1` e a lista de campos também: quando falta espaço encolhem e fazem scroll, em vez de saírem do ecrã.
  // Só precisamos de saber SE o teclado está aberto (para esconder os botões secundários).
  const [comTeclado, setComTeclado] = useState(false);
  const scrollRef = useRef(null);
  const posicoes = useRef({}); // y de cada campo dentro do scroll, para o trazer à vista ao focar

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const aoMostrar = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setComTeclado(true));
    const aoEsconder = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setComTeclado(false));
    return () => {
      aoMostrar.remove();
      aoEsconder.remove();
    };
  }, []);
  useEffect(() => { if (!visivel) setComTeclado(false); }, [visivel]);

  const guardarPosicao = chave => e => { posicoes.current[chave] = e.nativeEvent.layout.y; };
  const trazerCampo = chave => () => {
    // Pequena espera: o teclado ainda está a abrir e a altura do scroll a ajustar-se.
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, (posicoes.current[chave] ?? 0) - 8), animated: true }), 250);
  };

  const alternarDispositivo = nome => setDispositivos(a => (a.includes(nome) ? a.filter(x => x !== nome) : [...a, nome]));

  const juntar = async obter => {
    if (midia.length >= MAX_MIDIA) { Alert.alert('Limite atingido', `Podes juntar até ${MAX_MIDIA} fotos/vídeos.`); return; }
    Keyboard.dismiss();
    try {
      const novos = await obter();
      if (novos.length) setMidia(a => [...a, ...novos].slice(0, MAX_MIDIA));
    } catch (erro) {
      Alert.alert('Não foi possível juntar', erro.message);
    }
  };

  const limpar = () => {
    setTitulo('');
    setDescricao('');
    setMidia([]);
    setDificuldade(null);
    setDispositivos([]);
  };

  const confirmar = (saltar = false) => {
    Keyboard.dismiss();
    const dados = saltar
      ? { titulo: '', descricao: '', midia: [], dificuldade: null, dispositivos: [] }
      : { titulo: titulo.trim(), descricao: descricao.trim(), midia, dificuldade, dispositivos };
    limpar(); // a próxima actividade começa com a folha limpa (antes ficava o texto da anterior)
    onConfirmar?.(dados);
  };

  return (
    <Modal visible={visivel} transparent statusBarTranslucent animationType="slide" onRequestClose={onCancelar}>
      <KeyboardAvoidingView style={[styles.raiz, { paddingTop: insets.top + MARGEM_TOPO }]} behavior="padding">
        <Pressable style={styles.fundo} onPress={onCancelar} accessibilityLabel="Continuar a actividade" />
        <View
          style={[
            styles.folha,
            // Com o teclado aberto a barra de navegação já não está por baixo da folha.
            { paddingBottom: (comTeclado ? 0 : insets.bottom) + espacamento.md },
          ]}>
          <View style={styles.pega} />
          <Text style={tipografia.h3}>Terminar actividade</Text>
          <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginTop: 2 }]}>Tudo aqui é facultativo. A actividade está em pausa.</Text>

          {/* `flexShrink: 1` (e não uma altura fixa): a lista encolhe quando o teclado abre, por cima ficam sempre o cabeçalho
              da folha e, por baixo, os botões. */}
          <ScrollView ref={scrollRef} style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View onLayout={guardarPosicao('titulo')}>
              <Text style={styles.rotulo}>Título</Text>
              <TextInput
                value={titulo}
                onChangeText={setTitulo}
                onFocus={trazerCampo('titulo')}
                placeholder="Dá um nome à actividade (opcional)"
                placeholderTextColor={cores.textMuted}
                maxLength={MAX_TITULO}
                returnKeyType="next"
                autoCapitalize="sentences"
                style={[tipografia.bodySmall, styles.campoTitulo]}
                accessibilityLabel="Título da actividade"
              />
            </View>

            <View onLayout={guardarPosicao('descricao')}>
              <Text style={styles.rotulo}>Descrição</Text>
              <TextInput
                value={descricao}
                onChangeText={setDescricao}
                onFocus={trazerCampo('descricao')}
                placeholder="Como correu? (opcional)"
                placeholderTextColor={cores.textMuted}
                maxLength={MAX_DESCRICAO}
                multiline
                style={[tipografia.bodySmall, styles.campo]}
                accessibilityLabel="Descrição da actividade"
              />
            </View>

            <Text style={styles.rotulo}>Foto ou vídeo</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ columnGap: espacamento.sm }}>
              {midia.map(m => (
                <View key={m.id} style={styles.miniatura}>
                  <Image source={{ uri: m.uri }} style={StyleSheet.absoluteFill} />
                  {m.tipo === 'video' ? <View style={styles.videoSelo}><Icone name="video" size={12} color="#fff" /></View> : null}
                  <Pressable style={styles.remover} onPress={() => setMidia(a => a.filter(x => x.id !== m.id))} accessibilityLabel="Remover" hitSlop={6}>
                    <Icone name="x" size={12} color="#fff" />
                  </Pressable>
                </View>
              ))}
              <Pressable style={styles.adicionar} onPress={() => juntar(() => perguntarEUsarCamara())} accessibilityRole="button" accessibilityLabel="Tirar foto ou vídeo">
                <Icone name="camera" size={20} color={cores.textSecondary} />
              </Pressable>
              <Pressable style={styles.adicionar} onPress={() => juntar(() => escolherDaGaleria(MAX_MIDIA - midia.length))} accessibilityRole="button" accessibilityLabel="Escolher da galeria">
                <Icone name="image" size={20} color={cores.textSecondary} />
              </Pressable>
            </ScrollView>

            <Text style={styles.rotulo}>Dispositivos utilizados</Text>
            <View style={styles.pilulas}>
              {DISPOSITIVOS.map(d => {
                const activo = dispositivos.includes(d);
                return (
                  <Pressable key={d} onPress={() => alternarDispositivo(d)} style={[styles.pilula, activo && { backgroundColor: cores.primary }]} accessibilityRole="button" accessibilityState={{ selected: activo }}>
                    <Text style={styles.pilulaTexto}>{d}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.rotulo}>Dificuldade</Text>
            <View style={styles.pilulas}>
              {DIFICULDADES.map(d => {
                const activo = dificuldade === d.chave;
                return (
                  <Pressable key={d.chave} onPress={() => setDificuldade(activo ? null : d.chave)} style={[styles.pilula, activo && { backgroundColor: cores.primary }]} accessibilityRole="button" accessibilityState={{ selected: activo }}>
                    <Text style={styles.pilulaTexto}>{d.rotulo}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          <View style={{ rowGap: espacamento.sm, marginTop: espacamento.lg }}>
            <Botao title="Terminar e ver resumo" onPress={() => confirmar(false)} loading={aConcluir} />
            {/* Com o teclado aberto só fica o botão principal: dá mais espaço aos campos. */}
            {comTeclado ? null : <Botao title="Saltar" variant="ghost" onPress={() => confirmar(true)} disabled={aConcluir} />}
            {comTeclado ? null : <Botao title="Continuar actividade" variant="ghost" onPress={onCancelar} disabled={aConcluir} />}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const criarEstilos = cores => StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  folha: { flexShrink: 1, backgroundColor: cores.background, borderTopLeftRadius: raio.lg, borderTopRightRadius: raio.lg, paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm },
  pega: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.border ?? cores.surfaceAlt, marginBottom: espacamento.md },
  scroll: { flexGrow: 0, flexShrink: 1, maxHeight: 420 },
  campoTitulo: { backgroundColor: cores.surfaceAlt, color: cores.textPrimary, borderRadius: 12, paddingHorizontal: espacamento.md, paddingVertical: 10, minHeight: 44 },
  rotulo: { fontFamily: tipografia.fontFamily.bold, fontSize: 13, color: cores.textPrimary, marginTop: espacamento.lg, marginBottom: espacamento.xs },
  campo: { backgroundColor: cores.surfaceAlt, color: cores.textPrimary, borderRadius: 12, paddingHorizontal: espacamento.md, paddingVertical: 8, minHeight: 56, maxHeight: 110, textAlignVertical: 'top' },
  miniatura: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', backgroundColor: cores.surfaceAlt },
  videoSelo: { position: 'absolute', left: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 8, padding: 3 },
  remover: { position: 'absolute', right: 3, top: 3, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 9, width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  adicionar: { width: 64, height: 64, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: cores.textMuted, alignItems: 'center', justifyContent: 'center' },
  pilulas: { flexDirection: 'row', flexWrap: 'wrap', gap: espacamento.sm },
  pilula: { paddingHorizontal: espacamento.md, height: 34, borderRadius: raio.full, borderWidth: 1.5, borderColor: cores.primaryText, alignItems: 'center', justifyContent: 'center' },
  pilulaTexto: { fontFamily: tipografia.fontFamily.semiBold, fontSize: 13, color: cores.textPrimary },
});
