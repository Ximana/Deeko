import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Modal,
  Pressable,
  FlatList,
  TextInput,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Avatar from './Avatar';
import Icone from './Icone';
import FolhaDenunciar from './FolhaDenunciar';
import { mensagemDoErro } from '../utils/social';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

const MAX_CARACTERES = 300;
const { post } = tipografia;

function tempoRelativo(iso) {
  const minutos = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias < 7) return `há ${dias} d`;
  return new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });
}

/**
 * Folha (a partir de baixo) com as "dicas" (comentários) de uma publicação:
 * lista para ler + campo fixo em baixo para meter uma nova dica. Segue o
 * mesmo padrão visual do `MenuOpcoes` (os "três pontos"), por isso não
 * precisa de ecrã novo nem de navegação.
 *
 * `comentarios`: [{ id, utilizador: { id, nome, avatarUrl }, texto, data }]
 *   (do mais antigo para o mais recente - o novo aparece no fim da lista).
 * `onEnviar(texto)`: chamado com o texto já sem espaços nas pontas.
 * `utilizador`: quem está a comentar (só para o avatar do campo de texto).
 *
 * Fase 7 (dicas reais, em páginas): `temMais` + `onMais` carregam as dicas anteriores; `aCarregar` mostra a
 * rodinha; `erro` explica uma falha de leitura. `onEliminar(dica)` (a tua, ou qualquer uma se fores o autor da
 * publicação - `autorDaPublicacao`) e `onDenunciar(dica, motivo, detalhe)` (dicas dos outros) abrem-se tocando
 * nos três pontos de cada dica. `onEnviar` pode ser assíncrona: se falhar, o texto fica para tentares outra vez.
 */
export default function FolhaComentarios({
  visivel, onFechar, comentarios = [], onEnviar, utilizador,
  temMais = false, aCarregar = false, erro = null, onMais, onEliminar, onDenunciar, autorDaPublicacao = false,
}) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [texto, setTexto] = useState('');
  const [tecladoVisivel, setTecladoVisivel] = useState(false);
  const listaRef = useRef(null);
  const [aEnviar, setAEnviar] = useState(false);
  const [alvoDenuncia, setAlvoDenuncia] = useState(null);
  const deveRolarParaFim = useRef(false);

  // Com o teclado aberto, já não precisamos da margem da barra inferior.
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const aoMostrar = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTecladoVisivel(true));
    const aoEsconder = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTecladoVisivel(false));
    return () => {
      aoMostrar.remove();
      aoEsconder.remove();
    };
  }, []);

  const podeEnviar = texto.trim().length > 0 && !aEnviar;

  const enviar = async () => {
    const limpo = texto.trim();
    if (!limpo || aEnviar) return;
    deveRolarParaFim.current = true;
    setAEnviar(true);
    try {
      await onEnviar?.(limpo);
      setTexto('');
    } catch (e) {
      deveRolarParaFim.current = false;
      Alert.alert('Não foi possível enviar a dica', mensagemDoErro(e));
    } finally {
      setAEnviar(false);
    }
  };

  const abrirOpcoes = item => {
    const minha = item.utilizador.id === utilizador?.id;
    const botoes = [];
    if (onEliminar && (minha || autorDaPublicacao)) {
      botoes.push({
        text: 'Eliminar dica',
        style: 'destructive',
        onPress: () => Promise.resolve(onEliminar(item)).catch(e => Alert.alert('Não foi possível eliminar', mensagemDoErro(e))),
      });
    }
    if (onDenunciar && !minha) botoes.push({ text: 'Denunciar dica', style: 'destructive', onPress: () => setAlvoDenuncia(item) });
    if (!botoes.length) return;
    botoes.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert(`Dica de ${item.utilizador.nome}`, undefined, botoes);
  };

  const renderizarItem = ({ item }) => (
    <View style={styles.item}>
      <Avatar uri={item.utilizador.avatarUrl} nome={item.utilizador.nome} size={36} />
      <View style={styles.itemCorpo}>
        <View style={styles.itemCabecalho}>
          <Text style={[post.titulo, styles.itemNome]} numberOfLines={1}>{item.utilizador.nome}</Text>
          <Text style={[post.apoio, styles.apoio]}>{tempoRelativo(item.data)}</Text>
        </View>
        <Text style={post.corpo}>{item.texto}</Text>
      </View>
      {onEliminar || onDenunciar ? (
        <Pressable onPress={() => abrirOpcoes(item)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Opções da dica" style={styles.itemOpcoes}>
          <Icone name="more-horizontal" size={16} color={cores.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <KeyboardAvoidingView style={styles.raiz} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.fundo} onPress={onFechar} accessibilityLabel="Fechar dicas" />

        <View style={styles.folha}>
          <View style={styles.pega} />
          <View style={styles.cabecalho}>
            <Text style={post.titulo}>Dicas</Text>
            <Pressable onPress={onFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar dicas">
              <Icone name="x" size={20} color={cores.textSecondary} />
            </Pressable>
          </View>

          <FlatList
            ref={listaRef}
            data={comentarios}
            keyExtractor={c => String(c.id)}
            renderItem={renderizarItem}
            style={styles.lista}
            contentContainerStyle={comentarios.length === 0 ? styles.listaVazia : styles.listaConteudo}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => {
              if (deveRolarParaFim.current) {
                deveRolarParaFim.current = false;
                listaRef.current?.scrollToEnd({ animated: true });
              }
            }}
            ListHeaderComponent={
              temMais || erro ? (
                <View style={styles.maisLinha}>
                  {erro ? <Text style={[post.apoio, styles.vazioTexto]}>{erro}</Text> : null}
                  {temMais ? (
                    <Pressable onPress={onMais} disabled={aCarregar} hitSlop={8} accessibilityRole="button" accessibilityLabel="Ver dicas anteriores">
                      <Text style={[post.titulo, { color: cores.primaryText }]}>{aCarregar ? 'A carregar…' : 'Ver dicas anteriores'}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null
            }
            ListEmptyComponent={
              aCarregar ? (
                <View style={styles.vazio}><ActivityIndicator color={cores.primaryText} /></View>
              ) : (
                <View style={styles.vazio}>
                  <Icone name="message-circle" size={28} color={cores.textMuted} />
                  <Text style={[post.apoio, styles.vazioTexto]}>Ainda sem dicas. Sê o primeiro a meter uma!</Text>
                </View>
              )
            }
          />

          <View style={[styles.campo, { paddingBottom: tecladoVisivel ? espacamento.sm : insets.bottom + espacamento.sm }]}>
            <Avatar uri={utilizador?.avatarUrl} nome={utilizador?.nome} size={32} />
            <TextInput
              value={texto}
              onChangeText={setTexto}
              placeholder="Mete uma dica..."
              placeholderTextColor={cores.textMuted}
              multiline
              maxLength={MAX_CARACTERES}
              style={[post.corpo, styles.input]}
              accessibilityLabel="Escrever dica"
            />
            <Pressable
              onPress={enviar}
              disabled={!podeEnviar}
              hitSlop={6}
              style={[styles.botaoEnviar, podeEnviar && styles.botaoEnviarActivo]}
              accessibilityRole="button"
              accessibilityLabel="Enviar dica"
              accessibilityState={{ disabled: !podeEnviar }}>
              <Icone name="send" size={17} color={podeEnviar ? cores.textOnPrimary : cores.textDisabled} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
      <FolhaDenunciar
        visivel={!!alvoDenuncia}
        onFechar={() => setAlvoDenuncia(null)}
        titulo="Denunciar dica"
        onEnviar={(motivo, detalhe) => onDenunciar?.(alvoDenuncia, motivo, detalhe)}
      />
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: {
    height: '75%',
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    paddingTop: espacamento.sm,
  },
  pega: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: raio.full,
    backgroundColor: cores.border, marginBottom: espacamento.sm,
  },
  cabecalho: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, paddingBottom: espacamento.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divider,
  },
  lista: { flex: 1 },
  listaConteudo: { paddingHorizontal: espacamento.lg, paddingVertical: espacamento.md },
  listaVazia: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: espacamento.lg },
  item: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: espacamento.sm },
  itemCorpo: { flex: 1, marginLeft: espacamento.md },
  itemCabecalho: { flexDirection: 'row', alignItems: 'center' },
  itemNome: { flexShrink: 1, marginRight: espacamento.sm },
  itemOpcoes: { paddingLeft: espacamento.sm, paddingTop: 2 },
  maisLinha: { alignItems: 'center', paddingBottom: espacamento.md },
  apoio: { color: cores.textSecondary },
  vazio: { alignItems: 'center' },
  vazioTexto: { color: cores.textSecondary, marginTop: espacamento.sm, textAlign: 'center' },
  campo: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.divider,
    backgroundColor: cores.background,
  },
  input: {
    flex: 1, maxHeight: 100, marginHorizontal: espacamento.sm,
    backgroundColor: cores.surfaceAlt, color: cores.textPrimary,
    borderRadius: raio.lg, paddingHorizontal: espacamento.md,
    paddingTop: Platform.OS === 'ios' ? 10 : 8, paddingBottom: Platform.OS === 'ios' ? 10 : 8,
    textAlignVertical: 'center',
  },
  botaoEnviar: {
    width: 38, height: 38, borderRadius: raio.full,
    alignItems: 'center', justifyContent: 'center', backgroundColor: cores.surfaceAlt,
  },
  botaoEnviarActivo: { backgroundColor: cores.primary },
});
