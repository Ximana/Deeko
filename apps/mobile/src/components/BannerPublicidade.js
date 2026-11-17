import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking, Keyboard, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import { PUBLICIDADE } from '../config/publicidade';
import { useSubscricao } from '../context/ContextoSubscricao';
import { useAutenticacao } from '../context/ContextoAutenticacao';
import { escolherAnuncio, observarAnuncios } from '../services/firebase/anuncios';

/**
 * Espaço de publicidade colado ao fundo do ecrã, por baixo do menu inferior.
 * Montado uma única vez na raiz (NavegadorRaiz), por isso aparece em todas as
 * telas. Liga/desliga em src/config/publicidade.js (`ACTIVA`).
 * Com subscrição activa o anúncio desaparece, mas fica um espaço vazio com a
 * altura da área segura inferior (o menu inferior conta com ela, ver `insetInferior`).
 *
 * FASE 12 - decisão: faixa PRÓPRIA (vendida directamente), não rede de anúncios (ver docs/PUBLICIDADE.md). A campanha vem do
 * back-office (`anuncios`, a primeira por ordem dentro da janela); sem campanha, o texto da casa (config/publicidade.js).
 * Enquanto não se sabe se a conta é subscritora (arranque / reinstalação) não se mostra anúncio: ninguém pago vê um anúncio a piscar.
 */
export default function BannerPublicidade() {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const [tecladoVisivel, setTecladoVisivel] = useState(false);
  const { subscricaoActiva, subscricaoPronta } = useSubscricao();
  const { utilizador } = useAutenticacao();
  const idUtilizador = utilizador?.id ?? null;
  const demo = !!idUtilizador && String(idUtilizador).startsWith('demo');
  const [anuncios, setAnuncios] = useState([]);
  const [, tictac] = useState(0);

  // Campanhas em tempo real: só para contas reais que vão ver a faixa (subscritores e convidados não gastam leituras).
  const aObservar = !!idUtilizador && !demo && subscricaoPronta && !subscricaoActiva && PUBLICIDADE.ACTIVA;
  useEffect(() => {
    if (!aObservar) { setAnuncios([]); return undefined; }
    return observarAnuncios(setAnuncios, () => setAnuncios([]));
  }, [aObservar]);
  // A janela de datas de uma campanha pode abrir/fechar com a app aberta.
  useEffect(() => {
    if (!aObservar) return undefined;
    const t = setInterval(() => tictac(n => n + 1), 60000);
    return () => clearInterval(t);
  }, [aObservar]);

  // No Android o teclado encolhe a janela e o espaço ficaria colado a ele,
  // a roubar área útil - esconde-se enquanto o teclado está aberto.
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const aoMostrar = Keyboard.addListener('keyboardDidShow', () => setTecladoVisivel(true));
    const aoEsconder = Keyboard.addListener('keyboardDidHide', () => setTecladoVisivel(false));
    return () => {
      aoMostrar.remove();
      aoEsconder.remove();
    };
  }, []);

  if (!PUBLICIDADE.ACTIVA || tecladoVisivel) return null;
  if (subscricaoActiva || (idUtilizador && !subscricaoPronta)) return <View style={{ height: insets.bottom, backgroundColor: cores.background }} />;

  const anuncio = aObservar ? escolherAnuncio(anuncios) : null;
  const texto = anuncio?.texto ?? PUBLICIDADE.TEXTO;
  const link = anuncio ? anuncio.link : PUBLICIDADE.LINK;
  const conteudo = (
    <Text style={[tipografia.body, styles.texto]} numberOfLines={1}>{texto}</Text>
  );

  return (
    <View style={[styles.caixa, { height: PUBLICIDADE.ALTURA + insets.bottom, paddingBottom: insets.bottom }]}>
      {link ? (
        <Pressable
          style={styles.area}
          onPress={() => Linking.openURL(link).catch(() => {})}
          accessibilityRole="link"
          accessibilityLabel={texto}>
          {conteudo}
        </Pressable>
      ) : (
        <View style={styles.area} accessibilityLabel="Espaço de publicidade">{conteudo}</View>
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  // Creme (tema claro), como no design de referência.
  caixa: { backgroundColor: cores.promoSoft },
  area: { flex: 1, justifyContent: 'center', paddingHorizontal: espacamento.xl },
  texto: { color: cores.textPrimary },
});
