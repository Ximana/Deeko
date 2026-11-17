import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Image, Keyboard, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Texto as Text, Cabecalho, CampoTexto, Botao, Icone, Chip, SeletorTipo, Cartao } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { escolherFoto } from '../../utils/midia';
import { mensagemDoErro } from '../../utils/social';
import { obterPosicaoActual } from '../../utils/posicaoActual';
import {
  LIMITES_COMUNIDADE, dataHoraParaMs, msParaDataHora, novoIdEvento, validarFormularioEvento,
} from '../../utils/comunidade';
import { apagarImagemAntiga, criarEvento, editarEvento, enviarBannerDoEvento, obterEvento } from '../../services/firebase';

/**
 * Criar / editar evento (conta real; gratuito ou, para organizadores aprovados, pago). O banner vai primeiro para o Storage e só depois se pede à Function que crie
 * o evento. O ponto de encontro (GPS) é opcional e serve para o check-in por localização; sem ele o check-in faz-se
 * com o código de presença que o organizador mostra. Com `route.params.id` é o modo EDIÇÃO; com `matangaId`, o evento
 * é da Matanga (público ou só para os seus Kamones).
 */
export default function EcraCriarEventoReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const idEdicao = route?.params?.id ?? null;
  const editar = !!idEdicao;
  const matangaId = route?.params?.matangaId ?? null;
  const matangaNome = route?.params?.matangaNome ?? null;

  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('CORRIDA');
  const [dataTexto, setDataTexto] = useState('');
  const [horaTexto, setHoraTexto] = useState('');
  const [fimTexto, setFimTexto] = useState('');
  const [local, setLocal] = useState('');
  const [capacidade, setCapacidade] = useState('');
  const [distancia, setDistancia] = useState('');
  const [descricao, setDescricao] = useState('');
  const [regulamento, setRegulamento] = useState('');
  const [aprovacao, setAprovacao] = useState(false);
  const [preco, setPreco] = useState('');
  const [precoOriginal, setPrecoOriginal] = useState(0); // preço com que o evento foi criado (edição)
  const [soKamones, setSoKamones] = useState(false);
  const [ponto, setPonto] = useState(null); // { latitude, longitude }
  const [banner, setBanner] = useState(null); // { uri, remota? }
  const [bannerOriginal, setBannerOriginal] = useState(null);
  const [erros, setErros] = useState({});
  const [aGuardar, setAGuardar] = useState(false);
  const [aLocalizar, setALocalizar] = useState(false);
  const [aCarregar, setACarregar] = useState(editar);
  const [inscritos, setInscritos] = useState(0);

  useEffect(() => {
    if (!editar) return undefined;
    let activo = true;
    obterEvento(uid, idEdicao).then(e => {
      if (!activo) return;
      if (!e || !e.eOrganizador || e.cancelado) { Alert.alert('Não é possível editar', 'Só o organizador edita um evento que não foi cancelado.'); navigation.goBack(); return; }
      const { dataTexto: d, horaTexto: h } = msParaDataHora(e.dataMs);
      setTitulo(e.titulo); setTipo(e.tipo); setDataTexto(d); setHoraTexto(h);
      setFimTexto(e.fimMs ? msParaDataHora(e.fimMs).horaTexto : '');
      setLocal(e.local); setCapacidade(String(e.capacidade)); setDistancia(e.distanciaKm ? String(e.distanciaKm) : '');
      setDescricao(e.descricao); setRegulamento(e.regulamento.map(r => r.texto).join('\n\n')); setAprovacao(e.aprovacao);
      setSoKamones(e.visibilidade === 'KAMONES');
      setPreco(e.preco > 0 ? String(e.preco) : '');
      setPrecoOriginal(e.preco);
      if (e.latitude != null) setPonto({ latitude: e.latitude, longitude: e.longitude });
      if (e.bannerUrl) { setBanner({ uri: e.bannerUrl, remota: true }); setBannerOriginal(e.bannerUrl); }
      setInscritos(e.participantes);
      setACarregar(false);
    }).catch(() => { if (activo) { Alert.alert('Sem ligação', 'Não foi possível carregar o evento.'); navigation.goBack(); } });
    return () => { activo = false; };
  }, [editar, idEdicao, uid, navigation]);

  const alterar = (campo, setter) => texto => {
    setter(texto);
    if (erros[campo]) setErros(a => { const { [campo]: _x, ...resto } = a; return resto; });
  };

  const escolherBanner = async () => {
    Keyboard.dismiss();
    try {
      const foto = await escolherFoto();
      if (foto) setBanner({ uri: foto.uri, remota: false });
    } catch (erro) {
      Alert.alert('Não foi possível juntar a imagem', erro.message);
    }
  };

  const usarMinhaLocalizacao = async () => {
    setALocalizar(true);
    try {
      const p = await obterPosicaoActual();
      setPonto({ latitude: p.latitude, longitude: p.longitude });
    } catch (erro) {
      Alert.alert('Localização', erro.message);
    } finally {
      setALocalizar(false);
    }
  };

  const submeter = async () => {
    const e = validarFormularioEvento({ titulo, dataTexto, horaTexto, fimTexto, local, capacidade, descricao, preco, aprovacao, podePagos: podeCobrar || precoOriginal > 0 }, editar ? 0 : Date.now());
    if (editar && inscritos > 1 && (Number(preco) || 0) !== precoOriginal) e.preco = 'O preço não pode mudar depois de haver inscritos.';
    if (!e.capacidade && editar && Number(capacidade) < inscritos) e.capacidade = `Já há ${inscritos} inscritos: não pode ser menor.`;
    if (distancia.trim() && !(Number(distancia) > 0 && Number(distancia) <= 1000)) e.distancia = 'Distância inválida (km).';
    if (Object.keys(e).length) { setErros(e); return; }
    Keyboard.dismiss();
    setAGuardar(true);
    const id = editar ? idEdicao : novoIdEvento(uid);
    let novoBanner = null;
    try {
      if (banner && !banner.remota) novoBanner = await enviarBannerDoEvento(id, banner.uri);
      const campos = {
        titulo: titulo.trim(), tipo, dataMs: dataHoraParaMs(dataTexto, horaTexto),
        fimMs: fimTexto.trim() ? dataHoraParaMs(dataTexto, fimTexto) : null,
        local: local.trim(), capacidade: Number(capacidade), descricao: descricao.trim(),
        regulamento: regulamento.trim() ? [{ titulo: 'Regulamento', texto: regulamento.trim() }] : [],
        distanciaKm: distancia.trim() ? Number(distancia) : null,
        latitude: ponto?.latitude ?? null, longitude: ponto?.longitude ?? null,
        preco: Number(preco) || 0,
        aprovacao: aprovacao && !(Number(preco) > 0), visibilidade: matangaId || editar ? (soKamones ? 'KAMONES' : 'PUBLICO') : 'PUBLICO',
      };
      if (editar) {
        const bannerUrl = novoBanner ? novoBanner.url : banner ? bannerOriginal : null;
        await editarEvento(id, { ...campos, bannerUrl });
        if (bannerOriginal && bannerUrl !== bannerOriginal) apagarImagemAntiga(bannerOriginal);
        navigation.goBack();
      } else {
        await criarEvento({ id, ...campos, bannerUrl: novoBanner?.url ?? null, matangaId });
        navigation.replace(ROTAS.DETALHE_EVENTO, { id });
      }
    } catch (erro) {
      if (novoBanner) apagarImagemAntiga(novoBanner.url);
      Alert.alert(editar ? 'Não foi possível guardar' : 'Não foi possível criar o evento', mensagemDoErro(erro));
    } finally {
      setAGuardar(false);
    }
  };

  const mostrarVisibilidade = !!matangaId || (editar && soKamones);
  // Só organizadores aprovados pela equipa cobram (há contrato e conta para o repasse). `organizadorEventos` vem do servidor.
  const podeCobrar = utilizador?.organizadorEventos === true;
  const precoBloqueado = editar && inscritos > 1;
  const eventoPago = Number(preco) > 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: cores.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Cabecalho title={editar ? 'Editar evento' : 'Criar evento'} subtitle={matangaNome ? `Matanga ${matangaNome}` : undefined} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable onPress={escolherBanner} style={styles.banner} accessibilityRole="button" accessibilityLabel="Escolher imagem do evento">
          {banner ? (
            <>
              <Image source={{ uri: banner.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <Pressable onPress={() => setBanner(null)} hitSlop={8} style={styles.removerBanner} accessibilityLabel="Remover imagem">
                <Icone name="x" size={16} color={cores.white} />
              </Pressable>
            </>
          ) : (
            <View style={styles.bannerVazio}>
              <Icone name="image" size={28} color={cores.primaryText} />
              <Text style={[tipografia.subtitle, { marginTop: espacamento.xs }]}>Adicionar imagem do evento</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Opcional</Text>
            </View>
          )}
        </Pressable>

        {podeCobrar || precoOriginal > 0 ? (
          <CampoTexto label="Preço da inscrição em Kz (vazio = gratuito)" icon="tag" value={preco} onChangeText={alterar('preco', t => setPreco(t.replace(/\D/g, '')))}
            placeholder="Ex.: 2500" keyboardType="number-pad" maxLength={6} error={erros.preco} editable={!precoBloqueado} />
        ) : (
          <Cartao style={styles.gratuito}>
            <Icone name="gift" size={18} color={cores.primaryText} />
            <Text style={[tipografia.bodySmall, styles.gratuitoTexto]}>O teu evento é gratuito. Para cobrar inscrições precisas de ser organizador aprovado pela equipa Deeko.</Text>
          </Cartao>
        )}
        {eventoPago ? (
          <Cartao style={styles.gratuito}>
            <Icone name="credit-card" size={18} color={cores.primaryText} />
            <Text style={[tipografia.bodySmall, styles.gratuitoTexto]}>
              {precoBloqueado ? 'Já há inscritos: o preço já não pode mudar. ' : ''}
              A inscrição confirma-se quando o pagamento é confirmado e a vaga fica reservada até lá. A Deeko fica com uma comissão e faz o repasse do restante 3 dias depois do evento. Se cancelares o evento, todos os pagamentos são reembolsados.
            </Text>
          </Cartao>
        ) : null}

        <CampoTexto label="Nome do evento" icon="calendar" value={titulo} onChangeText={alterar('titulo', setTitulo)} placeholder="Ex.: Corrida da Marginal"
          autoCapitalize="words" maxLength={LIMITES_COMUNIDADE.TITULO_MAX} error={erros.titulo} />
        <Text style={[tipografia.subtitle, styles.label]}>Tipo de actividade</Text>
        <SeletorTipo valor={tipo} onChange={setTipo} />
        <View style={styles.duasColunas}>
          <View style={styles.coluna}><CampoTexto label="Data" icon="calendar" value={dataTexto} onChangeText={alterar('dataTexto', setDataTexto)} placeholder="2026-11-11" keyboardType="numbers-and-punctuation" maxLength={10} error={erros.dataTexto} /></View>
          <View style={styles.coluna}><CampoTexto label="Hora" icon="clock" value={horaTexto} onChangeText={alterar('horaTexto', setHoraTexto)} placeholder="07:00" keyboardType="numbers-and-punctuation" maxLength={5} error={erros.horaTexto} /></View>
        </View>
        <CampoTexto label="Hora de fim (opcional)" icon="clock" value={fimTexto} onChangeText={alterar('fimTexto', setFimTexto)} placeholder="10:00" keyboardType="numbers-and-punctuation" maxLength={5} error={erros.fimTexto} />
        <CampoTexto label="Local" icon="map-pin" value={local} onChangeText={alterar('local', setLocal)} placeholder="Ex.: Parque da Cidadela" autoCapitalize="sentences" maxLength={LIMITES_COMUNIDADE.LOCAL_MAX} error={erros.local} />

        <Cartao style={styles.pontoCartao}>
          <Text style={tipografia.subtitle}>Ponto de encontro no mapa</Text>
          <Text style={[tipografia.caption, styles.ajuda]}>
            {ponto ? `Guardado (${ponto.latitude.toFixed(4)}, ${ponto.longitude.toFixed(4)}). Quem estiver a menos de ${LIMITES_COMUNIDADE.RAIO_CHECKIN_METROS} m confirma a presença por localização.`
              : 'Opcional. Estando no local do evento, usa a tua localização: os participantes confirmam a presença sem códigos.'}
          </Text>
          <View style={styles.botoesLinha}>
            <Botao title={ponto ? 'Actualizar com a minha localização' : 'Usar a minha localização'} variant="secondary" loading={aLocalizar} onPress={usarMinhaLocalizacao} style={{ flex: 1 }} />
            {ponto ? <Botao title="Remover" variant="secondary" onPress={() => setPonto(null)} /> : null}
          </View>
        </Cartao>

        <CampoTexto label="Vagas" icon="users" value={capacidade} onChangeText={alterar('capacidade', t => setCapacidade(t.replace(/\D/g, '')))} placeholder="Ex.: 100" keyboardType="number-pad" maxLength={6} error={erros.capacidade} />
        <CampoTexto label="Distância em km (opcional)" icon="activity" value={distancia} onChangeText={alterar('distancia', t => setDistancia(t.replace(',', '.')))} placeholder="Ex.: 5" keyboardType="decimal-pad" maxLength={6} error={erros.distancia} />
        <CampoTexto label="Descrição (opcional)" icon="align-left" value={descricao} onChangeText={alterar('descricao', setDescricao)} placeholder="Do que se trata, o que levar…" autoCapitalize="sentences" multiline numberOfLines={4} maxLength={LIMITES_COMUNIDADE.EVENTO_DESCRICAO_MAX} error={erros.descricao} />
        <CampoTexto label="Regulamento (opcional)" icon="file-text" value={regulamento} onChangeText={setRegulamento} placeholder="Regras para os participantes" autoCapitalize="sentences" multiline numberOfLines={4} maxLength={LIMITES_COMUNIDADE.REGULAMENTO_MAX} />

        <Text style={[tipografia.subtitle, styles.label]}>Inscrições</Text>
        <View style={styles.opcoes}>
          <Chip label="Entram logo" activo={!aprovacao} onPress={() => setAprovacao(false)} />
          <Chip label="Eu aprovo cada pessoa" activo={aprovacao && !eventoPago} onPress={() => (eventoPago ? Alert.alert('Evento pago', 'Num evento pago a inscrição confirma-se com o pagamento: não há aprovação.') : setAprovacao(true))} />
        </View>
        {mostrarVisibilidade ? (
          <>
            <Text style={[tipografia.subtitle, styles.label]}>Quem vê o evento?</Text>
            <View style={styles.opcoes}>
              <Chip label="Todos" activo={!soKamones} onPress={() => setSoKamones(false)} />
              <Chip label="Só Kamones da Matanga" activo={soKamones} onPress={() => setSoKamones(true)} />
            </View>
          </>
        ) : null}

        <Botao title={editar ? 'Guardar alterações' : 'Criar evento'} onPress={submeter} loading={aGuardar} disabled={aCarregar} style={{ marginTop: espacamento.md }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  label: { marginBottom: espacamento.sm },
  banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: raio.lg, overflow: 'hidden', backgroundColor: cores.surfaceAlt, marginBottom: espacamento.md },
  bannerVazio: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  removerBanner: { position: 'absolute', top: espacamento.sm, right: espacamento.sm, width: 28, height: 28, borderRadius: raio.full, backgroundColor: cores.sobreMidia, alignItems: 'center', justifyContent: 'center' },
  gratuito: { flexDirection: 'row', alignItems: 'center', backgroundColor: cores.primarySoft, marginBottom: espacamento.md },
  gratuitoTexto: { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 },
  duasColunas: { flexDirection: 'row', gap: espacamento.sm },
  coluna: { flex: 1 },
  pontoCartao: { marginBottom: espacamento.md },
  ajuda: { color: cores.textMuted, marginVertical: espacamento.xs },
  botoesLinha: { flexDirection: 'row', gap: espacamento.sm, marginTop: espacamento.xs },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacamento.sm, marginBottom: espacamento.md },
});
