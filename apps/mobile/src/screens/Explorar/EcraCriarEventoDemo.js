import React, { useState, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Image, Keyboard, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Texto as Text, Cabecalho, CampoTexto, Botao, Icone, Chip, SeletorTipo } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { criarEvento } from '../../utils/eventos';
import { validarCriarEvento } from '../../utils/validacao';
import { escolherFoto } from '../../utils/midia';
import { rotasGuardadas } from '../../utils/dadosSimulados';

export default function EcraCriarEventoDemo({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('CORRIDA');
  const [dataTexto, setDataTexto] = useState('');
  const [horaTexto, setHoraTexto] = useState('');
  const [local, setLocal] = useState('');
  const [capacidade, setCapacidade] = useState('');
  const [descricao, setDescricao] = useState('');
  const [banner, setBanner] = useState(null);
  const [precoTexto, setPrecoTexto] = useState('');
  const [regulamento, setRegulamento] = useState('');
  const [rotaId, setRotaId] = useState(null);
  const [erros, setErros] = useState({});
  const [aCriar, setACriar] = useState(false);

  const alterarCampo = (campo, setter) => texto => {
    setter(texto);
    if (erros[campo]) setErros(actual => { const { [campo]: _omitido, ...resto } = actual; return resto; });
  };

  const escolherBanner = async () => {
    Keyboard.dismiss();
    try {
      const foto = await escolherFoto();
      if (foto) setBanner(foto);
    } catch (erro) {
      Alert.alert('Não foi possível juntar a imagem', erro.message);
    }
  };

  const submeter = async () => {
    const errosValidacao = validarCriarEvento({ titulo, dataTexto, horaTexto, local, capacidade, precoTexto });
    if (Object.keys(errosValidacao).length > 0) {
      setErros(errosValidacao);
      return;
    }
    setACriar(true);
    try {
      const dataISO = new Date(`${dataTexto}T${horaTexto}:00`).toISOString();
      const novo = await criarEvento({
        titulo, tipo, dataISO, local, capacidade, descricao, regulamento,
        bannerUri: banner?.uri ?? null,
        preco: precoTexto.trim() ? Number(precoTexto) : 0,
        rota: rotasGuardadas.find(r => r.id === rotaId) ?? null,
      });
      navigation.replace(ROTAS.DETALHE_EVENTO, { id: novo.id });
    } catch (erro) {
      Alert.alert('Não foi possível criar o evento', 'Tenta novamente.');
    } finally {
      setACriar(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Cabecalho title="Criar evento" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable onPress={escolherBanner} style={styles.banner} accessibilityRole="button" accessibilityLabel="Escolher banner do evento">
          {banner ? (
            <>
              <Image source={{ uri: banner.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <Pressable onPress={() => setBanner(null)} hitSlop={8} style={styles.removerBanner} accessibilityLabel="Remover banner">
                <Icone name="x" size={16} color={cores.white} />
              </Pressable>
            </>
          ) : (
            <View style={styles.bannerVazio}>
              <Icone name="image" size={28} color={cores.primaryText} />
              <Text style={[tipografia.subtitle, { marginTop: espacamento.xs }]}>Adicionar banner do evento</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Imagem horizontal (16:9) · opcional</Text>
            </View>
          )}
        </Pressable>

        <CampoTexto
          label="Título"
          icon="edit-3"
          value={titulo}
          onChangeText={alterarCampo('titulo', setTitulo)}
          placeholder="Ex.: Corrida da Independência"
          autoCapitalize="sentences"
          error={erros.titulo}
        />

        <Text style={[tipografia.subtitle, styles.label]}>Tipo de actividade</Text>
        <SeletorTipo valor={tipo} onChange={setTipo} />

        <View style={styles.linha}>
          <CampoTexto
            label="Data"
            icon="calendar"
            value={dataTexto}
            onChangeText={alterarCampo('dataTexto', setDataTexto)}
            placeholder="AAAA-MM-DD"
            keyboardType="numbers-and-punctuation"
            error={erros.dataTexto}
            style={styles.campoMetade}
          />
          <CampoTexto
            label="Hora"
            icon="clock"
            value={horaTexto}
            onChangeText={alterarCampo('horaTexto', setHoraTexto)}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            error={erros.horaTexto}
            style={styles.campoMetade}
          />
        </View>

        <CampoTexto
          label="Local"
          icon="map-pin"
          value={local}
          onChangeText={alterarCampo('local', setLocal)}
          placeholder="Ex.: Marginal de Luanda"
          autoCapitalize="sentences"
          error={erros.local}
        />
        <CampoTexto
          label="Capacidade (nº de inscrições)"
          icon="users"
          value={capacidade}
          onChangeText={alterarCampo('capacidade', setCapacidade)}
          placeholder="Ex.: 100"
          keyboardType="number-pad"
          error={erros.capacidade}
        />
        <CampoTexto
          label="Preço da inscrição em Kz (opcional)"
          icon="credit-card"
          value={precoTexto}
          onChangeText={alterarCampo('precoTexto', setPrecoTexto)}
          placeholder="Vazio = inscrição gratuita"
          keyboardType="number-pad"
          error={erros.precoTexto}
        />
        <Text style={[tipografia.caption, styles.ajuda]}>
          Com preço, cada inscrito recebe uma referência Multicaixa e só fica confirmado depois de pagar.
        </Text>

        <Text style={[tipografia.subtitle, styles.label]}>Percurso da prova (opcional)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: espacamento.lg, flexGrow: 0 }}>
          <Chip label="Sem percurso" activo={rotaId == null} onPress={() => setRotaId(null)} />
          {rotasGuardadas.map(r => (
            <Chip key={r.id} label={`${r.nome} · ${String(r.distanciaKm).replace('.', ',')} km`} activo={rotaId === r.id} onPress={() => setRotaId(r.id)} />
          ))}
        </ScrollView>

        <CampoTexto
          label="Descrição (opcional)"
          icon="align-left"
          value={descricao}
          onChangeText={setDescricao}
          placeholder="Conta às pessoas do que se trata este evento"
          autoCapitalize="sentences"
          multiline
          numberOfLines={4}
        />

        <CampoTexto
          label="Regulamento (opcional)"
          icon="file-text"
          value={regulamento}
          onChangeText={setRegulamento}
          placeholder="Regras de participação, kit, tempo limite, segurança..."
          autoCapitalize="sentences"
          multiline
          numberOfLines={5}
        />

        <Botao title="Criar evento" onPress={submeter} loading={aCriar} style={{ marginTop: espacamento.md }} />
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
  ajuda: { color: cores.textMuted, marginTop: -espacamento.sm, marginBottom: espacamento.lg },
  linha: { flexDirection: 'row', gap: espacamento.sm },
  campoMetade: { flex: 1 },
});
