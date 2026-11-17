import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Image, Alert, Keyboard, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, CampoTexto, Botao, Icone, Chip, SeletorTipo } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { escolherFoto } from '../../utils/midia';
import { LIMITES_COMUNIDADE, novoIdMatanga, validarFormularioMatanga } from '../../utils/comunidade';
import { mensagemDoErro } from '../../utils/social';
import {
  apagarImagemAntiga, criarMatanga, editarMatanga, enviarCapaDaMatanga, obterMatanga,
} from '../../services/firebase';

/**
 * Criar / editar Matanga (conta real). A capa vai primeiro para o Storage (`matangas/{id}/capa_<ts>.jpg`) e só depois se
 * pede à Function que crie/edite; se a Function falhar, a capa acabada de enviar é apagada (não ficam ficheiros órfãos).
 * Com `route.params.id` é o modo EDIÇÃO (só o dono e os administradores chegam aqui).
 */
export default function EcraCriarMatangaReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const idEdicao = route?.params?.id ?? null;
  const editar = !!idEdicao;

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState('CORRIDA');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [privada, setPrivada] = useState(false);
  const [capa, setCapa] = useState(null); // { uri, remota? }
  const [capaOriginal, setCapaOriginal] = useState(null);
  const [erros, setErros] = useState({});
  const [aGuardar, setAGuardar] = useState(false);
  const [aCarregar, setACarregar] = useState(editar);

  useEffect(() => {
    if (!editar) return undefined;
    let activo = true;
    obterMatanga(uid, idEdicao).then(m => {
      if (!activo) return;
      if (!m) { Alert.alert('Matanga indisponível', 'Esta Matanga já não está disponível.'); navigation.goBack(); return; }
      setNome(m.nome); setTipo(m.tipo); setLocal(m.local); setDescricao(m.descricao); setPrivada(m.privada);
      if (m.capaUrl) { setCapa({ uri: m.capaUrl, remota: true }); setCapaOriginal(m.capaUrl); }
      setACarregar(false);
    }).catch(() => { if (activo) { setACarregar(false); Alert.alert('Sem ligação', 'Não foi possível carregar a Matanga.'); navigation.goBack(); } });
    return () => { activo = false; };
  }, [editar, idEdicao, uid, navigation]);

  const escolherCapa = async () => {
    Keyboard.dismiss();
    try {
      const foto = await escolherFoto();
      if (foto) setCapa({ uri: foto.uri, remota: false });
    } catch (erro) {
      Alert.alert('Não foi possível juntar a imagem', erro.message);
    }
  };

  const guardar = async () => {
    const e = validarFormularioMatanga({ nome, descricao, local });
    if (Object.keys(e).length) { setErros(e); return; }
    Keyboard.dismiss();
    setAGuardar(true);
    const id = editar ? idEdicao : novoIdMatanga(uid);
    let novaCapa = null;
    try {
      if (capa && !capa.remota) novaCapa = await enviarCapaDaMatanga(id, capa.uri);
      const campos = { nome: nome.trim(), tipo, descricao: descricao.trim(), local: local.trim(), privada };
      if (editar) {
        const capaUrl = novaCapa ? novaCapa.url : capa ? capaOriginal : null;
        await editarMatanga(id, { ...campos, capaUrl });
        if (capaOriginal && capaUrl !== capaOriginal) apagarImagemAntiga(capaOriginal);
        navigation.goBack();
      } else {
        await criarMatanga({ id, ...campos, capaUrl: novaCapa?.url ?? null });
        // `replace`: ao voltar atrás a partir de "Convidar" não se regressa a este formulário.
        navigation.replace(ROTAS.CONVIDAR_KAMONES, { id, aposCriar: true });
      }
    } catch (erro) {
      if (novaCapa) apagarImagemAntiga(novaCapa.url); // a Function falhou: não deixar a capa órfã
      Alert.alert(editar ? 'Não foi possível guardar' : 'Não foi possível criar a Matanga', mensagemDoErro(erro));
    } finally {
      setAGuardar(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: cores.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Cabecalho title={editar ? 'Editar Matanga' : 'Criar Matanga'} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable onPress={escolherCapa} style={styles.banner} accessibilityRole="button" accessibilityLabel="Escolher capa da Matanga">
          {capa ? (
            <>
              <Image source={{ uri: capa.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <Pressable onPress={() => setCapa(null)} hitSlop={8} style={styles.removerBanner} accessibilityLabel="Remover capa">
                <Icone name="x" size={16} color={cores.white} />
              </Pressable>
            </>
          ) : (
            <View style={styles.bannerVazio}>
              <Icone name="image" size={28} color={cores.primaryText} />
              <Text style={[tipografia.subtitle, { marginTop: espacamento.xs }]}>Adicionar capa da Matanga</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Imagem horizontal (16:9) · opcional</Text>
            </View>
          )}
        </Pressable>

        <CampoTexto label="Nome da Matanga" icon="users" value={nome} editable={!aCarregar}
          onChangeText={t => { setNome(t); if (erros.nome) setErros({}); }}
          placeholder="Ex.: Kero Runners" autoCapitalize="words" maxLength={LIMITES_COMUNIDADE.NOME_MAX} error={erros.nome} />

        <Text style={[tipografia.subtitle, styles.label]}>Tipo de actividade</Text>
        <SeletorTipo valor={tipo} onChange={setTipo} />

        <CampoTexto label="Local de encontro (opcional)" icon="map-pin" value={local} onChangeText={setLocal}
          placeholder="Ex.: Marginal de Luanda" autoCapitalize="sentences" maxLength={LIMITES_COMUNIDADE.LOCAL_MAX} error={erros.local} />
        <CampoTexto label="Descrição (opcional)" icon="align-left" value={descricao} onChangeText={setDescricao}
          placeholder="Conta à malta do que é esta Matanga" autoCapitalize="sentences" multiline numberOfLines={4}
          maxLength={LIMITES_COMUNIDADE.DESCRICAO_MAX} error={erros.descricao} />

        <Text style={[tipografia.subtitle, styles.label]}>Quem pode entrar?</Text>
        <View style={styles.privacidadeRow}>
          <Chip label="Qualquer pessoa" activo={!privada} onPress={() => setPrivada(false)} />
          <Chip label="Só por convite" activo={privada} onPress={() => setPrivada(true)} />
        </View>
        <Text style={[tipografia.caption, styles.ajuda]}>
          {privada
            ? 'Entra quem tu (ou os administradores) convidarem, quem tiver o código, ou quem pedir e for aceite.'
            : 'Qualquer pessoa pode encontrar a Matanga e juntar-se como Kamone.'}
        </Text>

        <Botao title={editar ? 'Guardar alterações' : 'Criar Matanga'} onPress={guardar} loading={aGuardar} disabled={aCarregar} style={{ marginTop: espacamento.md }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  label: { marginBottom: espacamento.sm },
  banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: raio.lg, overflow: 'hidden', backgroundColor: cores.surfaceAlt, marginBottom: espacamento.lg },
  bannerVazio: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  removerBanner: { position: 'absolute', top: espacamento.sm, right: espacamento.sm, width: 28, height: 28, borderRadius: raio.full, backgroundColor: cores.sobreMidia, alignItems: 'center', justifyContent: 'center' },
  privacidadeRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacamento.sm, marginBottom: espacamento.sm },
  ajuda: { color: cores.textMuted, marginBottom: espacamento.lg },
});
