import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Modal,
  Pressable,
  TextInput,
  Image,
  ScrollView,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import Avatar from './Avatar';
import Icone from './Icone';
import SeletorVisibilidade from './SeletorVisibilidade';
import { VISIBILIDADE, mensagemDoErro } from '../utils/social';
import { preferenciasDe } from '../services/firebase/perfil';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { MAX_MIDIA, escolherDaGaleria, perguntarEUsarCamara, formatarDuracao } from '../utils/midia';

const MAX_CARACTERES = 300;
const { post } = tipografia;

/**
 * Folha (a partir de baixo) para criar uma nova publicação ("dica") no feed,
 * como numa rede social: texto e/ou fotos e vídeos (da galeria ou da câmara).
 * O botão "Meter dica" no topo é o que publica - não há outro "Publicar".
 *
 * `onPublicar(texto, midia)`: `texto` já sem espaços nas pontas (pode ser '' se
 * só houver média) e `midia` = [{ id, uri, tipo, largura, altura, duracaoSeg }].
 * A folha fecha e limpa-se sozinha depois de publicar.
 * `utilizador`: quem publica ({ nome, avatarUrl }) - só para a identificação no topo.
 */
export default function FolhaNovaDica({ visivel, onFechar, onPublicar, utilizador }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [texto, setTexto] = useState('');
  const [midia, setMidia] = useState([]);
  const [visibilidade, setVisibilidade] = useState(VISIBILIDADE.AMIGOS);
  const [aEnviar, setAEnviar] = useState(false);
  const [tecladoVisivel, setTecladoVisivel] = useState(false);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const aoMostrar = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTecladoVisivel(true));
    const aoEsconder = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTecladoVisivel(false));
    return () => {
      aoMostrar.remove();
      aoEsconder.remove();
    };
  }, []);

  const podePublicar = (texto.trim().length > 0 || midia.length > 0) && !aEnviar;
  // Perfil privado (Definições): tudo fica só para amigos.
  const perfilPrivado = utilizador ? preferenciasDe(utilizador).perfilPublico === false : false;
  const restantes = MAX_MIDIA - midia.length;

  const fechar = () => {
    Keyboard.dismiss();
    onFechar?.();
  };

  // Publicar pode demorar (envio das fotos/vídeos): a folha fica aberta até acabar e, se falhar, mostra o motivo
  // e mantém o que escreveste.
  const publicar = async () => {
    const limpo = texto.trim();
    if ((!limpo && !midia.length) || aEnviar) return;
    setAEnviar(true);
    try {
      await onPublicar?.(limpo, midia, visibilidade);
      setTexto('');
      setMidia([]);
      fechar();
    } catch (erro) {
      Alert.alert('Não foi possível publicar', mensagemDoErro(erro));
    } finally {
      setAEnviar(false);
    }
  };

  // Junta o que veio do selector ao que já está escolhido (sem passar o limite).
  const acrescentar = async obterNovos => {
    if (restantes <= 0) {
      Alert.alert('Limite atingido', `Podes juntar até ${MAX_MIDIA} fotos/vídeos por dica.`);
      return;
    }
    Keyboard.dismiss();
    try {
      const novos = await obterNovos();
      if (novos.length) setMidia(actual => [...actual, ...novos].slice(0, MAX_MIDIA));
    } catch (erro) {
      Alert.alert('Não foi possível juntar', erro.message);
    }
  };

  const removerMidia = id => setMidia(actual => actual.filter(m => m.id !== id));

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={fechar}>
      <KeyboardAvoidingView style={styles.raiz} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.fundo} onPress={fechar} accessibilityLabel="Fechar" />

        <View style={[styles.folha, { paddingBottom: tecladoVisivel ? espacamento.md : insets.bottom + espacamento.md }]}>
          <View style={styles.pega} />

          <View style={styles.cabecalho}>
            <Pressable onPress={fechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancelar">
              <Text style={[post.corpo, styles.cancelar]}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={publicar}
              disabled={!podePublicar}
              hitSlop={10}
              style={[styles.botaoPublicar, podePublicar && styles.botaoPublicarActivo]}
              accessibilityRole="button"
              accessibilityLabel="Meter dica"
              accessibilityState={{ disabled: !podePublicar }}>
              <Text style={[post.titulo, { color: podePublicar || aEnviar ? cores.textOnPrimary : cores.textDisabled }]}>{aEnviar ? 'A enviar…' : 'Meter dica'}</Text>
            </Pressable>
          </View>

          <View style={styles.autorRow}>
            <Avatar uri={utilizador?.avatarUrl} nome={utilizador?.nome} size={40} iconeSemFoto />
            <Text style={[post.titulo, styles.autorNome]} numberOfLines={1}>{utilizador?.nome ?? 'Eu'}</Text>
          </View>

          <View style={styles.quemVe}>
            <SeletorVisibilidade valor={visibilidade} onMudar={setVisibilidade} bloqueado={perfilPrivado} />
          </View>

          <TextInput
            value={texto}
            onChangeText={setTexto}
            placeholder="Mete uma dica para a malta..."
            placeholderTextColor={cores.textMuted}
            multiline
            autoFocus
            maxLength={MAX_CARACTERES}
            style={[post.corpo, styles.input]}
            accessibilityLabel="Escrever dica"
          />

          {midia.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.midiaLista}>
              {midia.map(item => (
                <View key={item.id} style={styles.miniatura}>
                  {item.tipo === 'imagem' ? (
                    <Image source={{ uri: item.uri }} style={styles.miniaturaImg} />
                  ) : (
                    <View style={[styles.miniaturaImg, styles.miniaturaVideo]}>
                      <Icone name="play-circle" size={30} color={cores.white} />
                      {item.duracaoSeg ? (
                        <Text style={[post.apoio, styles.miniaturaDuracao]}>{formatarDuracao(item.duracaoSeg)}</Text>
                      ) : null}
                    </View>
                  )}
                  <Pressable
                    onPress={() => removerMidia(item.id)}
                    hitSlop={8}
                    style={styles.removerMidia}
                    accessibilityRole="button"
                    accessibilityLabel="Remover">
                    <Icone name="x" size={14} color={cores.white} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          ) : null}

          <View style={styles.barraFerramentas}>
            <Pressable
              onPress={() => acrescentar(() => escolherDaGaleria(restantes))}
              hitSlop={8}
              style={styles.ferramenta}
              accessibilityRole="button"
              accessibilityLabel="Juntar fotos ou vídeos da galeria">
              <Icone name="image" size={22} color={cores.primaryText} />
            </Pressable>
            <Pressable
              onPress={() => acrescentar(perguntarEUsarCamara)}
              hitSlop={8}
              style={styles.ferramenta}
              accessibilityRole="button"
              accessibilityLabel="Abrir a câmara">
              <Icone name="camera" size={22} color={cores.primaryText} />
            </Pressable>
            {midia.length ? (
              <Text style={[post.apoio, styles.contador, { marginTop: 0 }]}>{midia.length}/{MAX_MIDIA}</Text>
            ) : null}
            <Text style={[post.apoio, styles.contador, { marginTop: 0, marginLeft: 'auto' }]}>{texto.length}/{MAX_CARACTERES}</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  quemVe: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.sm },
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fundo: { ...StyleSheet.absoluteFillObject, backgroundColor: cores.overlay },
  folha: {
    backgroundColor: cores.background,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    paddingTop: espacamento.sm,
    paddingHorizontal: espacamento.lg,
  },
  pega: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: raio.full,
    backgroundColor: cores.border, marginBottom: espacamento.md,
  },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cancelar: { color: cores.textSecondary },
  botaoPublicar: {
    paddingHorizontal: espacamento.md, paddingVertical: espacamento.xs + 2,
    borderRadius: raio.full, backgroundColor: cores.surfaceAlt,
  },
  botaoPublicarActivo: { backgroundColor: cores.primary },
  autorRow: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.lg },
  autorNome: { flex: 1, marginLeft: espacamento.sm },
  input: {
    minHeight: 120, maxHeight: 220, marginTop: espacamento.md, padding: 0,
    color: cores.textPrimary, textAlignVertical: 'top',
  },
  contador: { color: cores.textMuted, marginTop: espacamento.sm },
  midiaLista: { marginTop: espacamento.md, flexGrow: 0 },
  miniatura: { marginRight: espacamento.sm },
  miniaturaImg: { width: 96, height: 96, borderRadius: raio.md, backgroundColor: cores.surfaceAlt },
  miniaturaVideo: { backgroundColor: cores.black, alignItems: 'center', justifyContent: 'center' },
  miniaturaDuracao: { color: cores.white, marginTop: 2 },
  removerMidia: {
    position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: raio.full,
    backgroundColor: cores.sobreMidia, alignItems: 'center', justifyContent: 'center',
  },
  barraFerramentas: {
    flexDirection: 'row', alignItems: 'center', marginTop: espacamento.md, paddingTop: espacamento.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.divider,
  },
  ferramenta: { marginRight: espacamento.lg },
});
