import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, Share, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  Texto as Text, Cabecalho, Cartao, Icone, Botao, BotaoIcone, VistaFade, ItemLista, Selo, CampoTexto, EstadoVazio,
} from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { obterConvite, aplicarCodigoConvite } from '../../services/firebase/convites';
import {
  mensagemConvite, normalizarCodigoConvite, formatarEntradaCodigo, pareceCodigoConvite, ROTULO_ESTADO_INDICACAO, TOM_ESTADO_INDICACAO,
} from '../../utils/convites';
import { lerConvitePendente, limparConvitePendente } from '../../utils/ligacoes';

/**
 * Convidar amigos (Fase 14): o meu código e link (abre a app ou mostra a pré-visualização), as regras da recompensa, as minhas
 * indicações e - só nos primeiros dias da conta, antes da 1.ª actividade - onde aplicar o código de quem me convidou.
 *
 * A recompensa NUNCA é paga aqui: o servidor paga os dois quando o convidado faz a 1.ª actividade válida (functions/convites).
 * A demonstração mostra um código de exemplo.
 */
const CODIGO_DEMO = 'DEEKO-8F3K2A';

const formatarData = ms => (ms ? new Date(ms).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' }) : '');

export default function EcraConvidarAmigos({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { eDemo } = useAutenticacao();
  const [copiado, setCopiado] = useState(false);
  const [convite, setConvite] = useState(null);
  const [estado, setEstado] = useState(eDemo ? 'PRONTO' : 'A_CARREGAR'); // A_CARREGAR | PRONTO | ERRO
  const [mensagemErro, setMensagemErro] = useState(null);
  const [codigoEscrito, setCodigoEscrito] = useState('');
  const [aAplicar, setAAplicar] = useState(false);
  const [erroCodigo, setErroCodigo] = useState(null);

  const carregar = useCallback(async () => {
    setEstado('A_CARREGAR');
    try {
      const c = await obterConvite();
      setConvite(c);
      setMensagemErro(null);
      setEstado('PRONTO');
      if (c.podeUsarCodigo) {
        // Um link aberto antes do registo deixa o código guardado: já vem preenchido.
        const pendente = await lerConvitePendente();
        if (pendente) {setCodigoEscrito(a => a || pendente);}
      }
    } catch (erro) {
      setMensagemErro(erro?.code === 'app/servidor' && erro.message ? erro.message : 'Não foi possível carregar o teu convite. Verifica a ligação e tenta de novo.');
      setEstado('ERRO');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!eDemo) {carregar();}
      return undefined;
    }, [eDemo, carregar]),
  );

  const codigoMostrado = eDemo ? CODIGO_DEMO : convite?.codigoVisivel;

  const partilhar = async () => {
    try {
      await Share.share({
        message: eDemo
          ? `Junta-te a mim na Deeko! Usa o meu código de convite: ${CODIGO_DEMO}`
          : mensagemConvite({ codigoVisivel: convite.codigoVisivel, ligacao: convite.ligacao, pontosConvidado: convite.pontosConvidado }),
      });
    } catch {
      // Utilizador cancelou a partilha - sem acção necessária.
    }
  };

  const copiar = () => {
    Clipboard.setString(codigoMostrado);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };

  const colar = async () => {
    try {
      const texto = (await Clipboard.getString()) ?? '';
      if (pareceCodigoConvite(texto)) {
        setCodigoEscrito(normalizarCodigoConvite(texto.trim()));
        setErroCodigo(null);
      } else {
        setErroCodigo('Não encontrámos um código de convite na área de transferência.');
      }
    } catch {
      setErroCodigo('Não foi possível colar. Escreve o código.');
    }
  };

  const aplicar = async () => {
    const codigo = normalizarCodigoConvite(codigoEscrito);
    if (!codigo) {
      setErroCodigo('Código inválido. Tem 6 letras ou números (ex.: DEEKO-8F3K2A).');
      return;
    }
    setAAplicar(true);
    setErroCodigo(null);
    try {
      const r = await aplicarCodigoConvite(codigo);
      await limparConvitePendente();
      setCodigoEscrito('');
      Alert.alert(
        'Código aplicado',
        `${r.convidante ? `Entraste com o convite de ${r.convidante}. ` : ''}Ganhas ${r.pontosConvidado} pontos quando fizeres a tua primeira actividade (pelo menos ${r.distanciaMinimaKm} km).`,
      );
      carregar();
    } catch (erro) {
      setErroCodigo(erro?.code === 'app/servidor' && erro.message ? erro.message : 'Não foi possível aplicar o código agora. Tenta de novo.');
    } finally {
      setAAplicar(false);
    }
  };

  // ------------------------------------------------------------------------------------ corpo
  const regras = convite
    ? `Tu ganhas ${convite.pontosConvidante} pontos e o teu amigo ganha ${convite.pontosConvidado}, assim que ele fizer a primeira actividade (pelo menos ${convite.distanciaMinimaKm} km).`
    : '';

  let conteudo;
  if (!eDemo && estado === 'A_CARREGAR' && !convite) {
    conteudo = (
      <View style={styles.centro} accessibilityLiveRegion="polite">
        <ActivityIndicator color={cores.primaryText} />
      </View>
    );
  } else if (!eDemo && estado === 'ERRO' && !convite) {
    conteudo = (
      <EstadoVazio
        icon="wifi-off"
        title="Não foi possível carregar"
        description={mensagemErro}
        action={<Botao title="Tentar de novo" variant="secondary" size="sm" fullWidth={false} onPress={carregar} />}
      />
    );
  } else {
    conteudo = (
      <>
        <VistaFade style={styles.hero}>
          <View style={styles.iconWrap}>
            <Icone name="gift" size={26} color={cores.textOnPrimary} />
          </View>
          <Text style={[tipografia.h2, styles.title]}>Convida e ganhem pontos</Text>
          <Text style={[tipografia.body, styles.description]}>
            {eDemo ? 'Tu e o teu amigo ganham pontos bónus assim que ele se juntar à Deeko.' : regras}
          </Text>
        </VistaFade>

        {!eDemo && convite && !convite.activo ? (
          <Cartao style={styles.aviso}>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>Os convites estão temporariamente indisponíveis. O teu código volta a funcionar assim que forem reactivados.</Text>
          </Cartao>
        ) : null}

        <Cartao style={styles.codeCard}>
          <View style={{ flex: 1 }}>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>O TEU CÓDIGO</Text>
            <Text style={styles.code} accessibilityLabel={`O teu código é ${codigoMostrado}`}>{codigoMostrado}</Text>
          </View>
          <BotaoIcone
            name={copiado ? 'check' : 'copy'}
            onPress={copiar}
            color={copiado ? cores.primaryText : cores.textPrimary}
            accessibilityLabel={copiado ? 'Código copiado' : 'Copiar código'}
          />
        </Cartao>

        <Botao
          title="Partilhar convite"
          icon={<Icone name="share-2" size={16} color={cores.textOnPrimary} />}
          onPress={partilhar}
          disabled={!eDemo && !convite?.activo}
          style={{ marginTop: espacamento.lg }}
        />
        {eDemo ? null : (
          <Botao
            title="Encontrar pessoas na app"
            variant="secondary"
            icon={<Icone name="search" size={16} color={cores.primaryText} />}
            onPress={() => navigation.navigate(ROTAS.ENCONTRAR_PESSOAS)}
            style={{ marginTop: espacamento.sm }}
          />
        )}

        {!eDemo && convite ? (
          <>
            <View style={styles.resumo}>
              <View style={styles.resumoItem}>
                <Text style={tipografia.h2}>{convite.resumo.registos}</Text>
                <Text style={[tipografia.caption, styles.resumoRotulo]}>Convidados</Text>
              </View>
              <View style={styles.resumoItem}>
                <Text style={tipografia.h2}>{convite.resumo.recompensadas}</Text>
                <Text style={[tipografia.caption, styles.resumoRotulo]}>Recompensados</Text>
              </View>
              <View style={styles.resumoItem}>
                <Text style={tipografia.h2}>{convite.resumo.pontosGanhos}</Text>
                <Text style={[tipografia.caption, styles.resumoRotulo]}>Pontos ganhos</Text>
              </View>
            </View>

            {convite.indicadoPor ? (
              <Cartao style={styles.bloco}>
                <Text style={tipografia.subtitle}>Entraste com um convite</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginTop: espacamento.xs }]}>
                  {convite.indicadoPor.nome ? `Convite de ${convite.indicadoPor.nome}. ` : ''}
                  {ROTULO_ESTADO_INDICACAO[convite.indicadoPor.estado] ?? ''}
                  {convite.indicadoPor.estado === 'PENDENTE' ? ` — faz uma actividade de pelo menos ${convite.distanciaMinimaKm} km e ganhas ${convite.pontosConvidado} pontos.` : '.'}
                </Text>
              </Cartao>
            ) : null}

            {convite.podeUsarCodigo ? (
              <Cartao style={styles.bloco}>
                <Text style={tipografia.subtitle}>Tens um código de convite?</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginVertical: espacamento.xs }]}>
                  Só se pode usar nos primeiros dias da conta e antes da primeira actividade.
                </Text>
                <CampoTexto
                  value={codigoEscrito}
                  onChangeText={t => { setCodigoEscrito(formatarEntradaCodigo(t)); setErroCodigo(null); }}
                  placeholder="DEEKO-XXXXXX"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={12}
                  error={erroCodigo}
                  accessibilityLabel="Código de convite"
                />
                <View style={styles.linhaBotoes}>
                  <Botao title="Colar" variant="secondary" size="sm" fullWidth={false} onPress={colar} />
                  <Botao title="Aplicar código" size="sm" fullWidth={false} loading={aAplicar} disabled={codigoEscrito.length === 0} onPress={aplicar} />
                </View>
              </Cartao>
            ) : null}

            {convite.indicacoes.length > 0 ? (
              <View style={styles.bloco}>
                <Text style={[tipografia.h3, { marginBottom: espacamento.xs }]}>Os teus convites</Text>
                {convite.indicacoes.map(i => (
                  <ItemLista
                    key={i.convidadoId}
                    title={i.nome ?? 'Amigo'}
                    subtitle={`${formatarData(i.criadoEmMs)} · ${ROTULO_ESTADO_INDICACAO[i.estado] ?? i.estado}`}
                    right={i.estado === 'RECOMPENSADA' ? <Selo label={`+${i.pontos} pts`} tone="primary" /> : <Selo label={ROTULO_ESTADO_INDICACAO[i.estado] ?? i.estado} tone={TOM_ESTADO_INDICACAO[i.estado] ?? 'neutral'} />}
                  />
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Convidar amigos" onBack={() => navigation.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {conteudo}
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  centro: { paddingVertical: espacamento.xxxl, alignItems: 'center' },
  hero: { alignItems: 'center', marginBottom: espacamento.xl },
  iconWrap: {
    width: 68, height: 68, borderRadius: raio.lg, backgroundColor: cores.primary,
    alignItems: 'center', justifyContent: 'center', marginBottom: espacamento.lg,
  },
  title: { textAlign: 'center', marginBottom: espacamento.sm },
  description: { textAlign: 'center', color: cores.textSecondary, paddingHorizontal: espacamento.sm },
  aviso: { marginBottom: espacamento.md },
  codeCard: { flexDirection: 'row', alignItems: 'center' },
  code: { ...tipografia.h1, color: cores.primaryDark, letterSpacing: 2, marginTop: espacamento.xs },
  resumo: { flexDirection: 'row', marginTop: espacamento.xl, marginBottom: espacamento.md },
  resumoItem: { flex: 1, alignItems: 'center' },
  resumoRotulo: { color: cores.textSecondary, marginTop: espacamento.xs },
  bloco: { marginTop: espacamento.lg },
  linhaBotoes: { flexDirection: 'row', justifyContent: 'space-between', marginTop: espacamento.sm },
});
