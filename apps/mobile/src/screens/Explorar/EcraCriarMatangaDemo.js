import React, { useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Image, Alert, Keyboard, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, CampoTexto, Botao, Icone, Chip, SeletorTipo } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { criarClube } from '../../utils/clubes';
import { escolherFoto } from '../../utils/midia';
import { validarCriarMatanga } from '../../utils/validacao';

/**
 * "Criar Matanga" - mesmo desenho do formulário "Criar evento"
 * (EcraCriarEvento): cabeçalho padrão, capa 16:9, campos, selector de tipo e
 * botão principal no fim. Depois de criada, segue para "Convidar Kamones".
 */
export default function EcraCriarMatangaDemo({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState('CORRIDA');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [privada, setPrivada] = useState(false);
  const [capa, setCapa] = useState(null);
  const [erros, setErros] = useState({});
  const [aCriar, setACriar] = useState(false);

  const escolherCapa = async () => {
    Keyboard.dismiss();
    try {
      const foto = await escolherFoto();
      if (foto) setCapa(foto);
    } catch (erro) {
      Alert.alert('Não foi possível juntar a imagem', erro.message);
    }
  };

  const criar = async () => {
    const errosValidacao = validarCriarMatanga({ nome });
    if (Object.keys(errosValidacao).length) {
      setErros(errosValidacao);
      return;
    }
    Keyboard.dismiss();
    setACriar(true);
    try {
      const nova = await criarClube({
        nome,
        tipo,
        descricao,
        local,
        privada,
        capaUri: capa?.uri ?? null,
        criador: utilizador ? { id: utilizador.id, nome: utilizador.nome, avatarUrl: utilizador.avatarUrl ?? null } : null,
      });
      // `replace`: ao voltar atrás a partir de "Convidar" não se regressa a este formulário.
      navigation.replace(ROTAS.CONVIDAR_KAMONES, { id: nova.id, aposCriar: true });
    } catch (erro) {
      Alert.alert('Não foi possível criar a Matanga', 'Tenta novamente.');
    } finally {
      setACriar(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Cabecalho title="Criar Matanga" onBack={() => navigation.goBack()} />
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

        <CampoTexto
          label="Nome da Matanga"
          icon="users"
          value={nome}
          onChangeText={t => {
            setNome(t);
            if (erros.nome) setErros({});
          }}
          placeholder="Ex.: Kero Runners"
          autoCapitalize="words"
          maxLength={40}
          error={erros.nome}
        />

        <Text style={[tipografia.subtitle, styles.label]}>Tipo de actividade</Text>
        <SeletorTipo valor={tipo} onChange={setTipo} />

        <CampoTexto
          label="Local de encontro (opcional)"
          icon="map-pin"
          value={local}
          onChangeText={setLocal}
          placeholder="Ex.: Marginal de Luanda"
          autoCapitalize="sentences"
        />
        <CampoTexto
          label="Descrição (opcional)"
          icon="align-left"
          value={descricao}
          onChangeText={setDescricao}
          placeholder="Conta à malta do que é esta Matanga"
          autoCapitalize="sentences"
          multiline
          numberOfLines={4}
          maxLength={200}
        />

        <Text style={[tipografia.subtitle, styles.label]}>Quem pode entrar?</Text>
        <View style={styles.privacidadeRow}>
          <Chip label="Qualquer pessoa" activo={!privada} onPress={() => setPrivada(false)} />
          <Chip label="Só por convite" activo={privada} onPress={() => setPrivada(true)} />
        </View>
        <Text style={[tipografia.caption, styles.ajuda]}>
          {privada
            ? 'Só entra quem tu convidares, ou quem tiver o código da Matanga.'
            : 'Qualquer pessoa pode encontrar a Matanga e juntar-se como Kamone.'}
        </Text>

        <Botao title="Criar Matanga" onPress={criar} loading={aCriar} style={{ marginTop: espacamento.md }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  label: { marginBottom: espacamento.sm },
  banner: {
    width: '100%', aspectRatio: 16 / 9, borderRadius: raio.lg, overflow: 'hidden',
    backgroundColor: cores.surfaceAlt, marginBottom: espacamento.lg,
  },
  bannerVazio: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  removerBanner: {
    position: 'absolute', top: espacamento.sm, right: espacamento.sm, width: 28, height: 28,
    borderRadius: raio.full, backgroundColor: cores.sobreMidia, alignItems: 'center', justifyContent: 'center',
  },
  privacidadeRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacamento.sm, marginBottom: espacamento.sm },
  ajuda: { color: cores.textMuted, marginBottom: espacamento.lg },
});
