import React, { useMemo } from 'react';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Texto';
import MarcaApp from './MarcaApp';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { ROTAS } from '../navigation/rotas';

// Cabeçalho dos ecrãs raiz das 5 abas (ver regra em Cabecalho.js).
//
// Mesmo padrão decorativo de quadrados usado nos ecrãs de autenticação -
// reforça a marca em qualquer ecrã de topo (fora dos fluxos de login).
const padraoQuadrados = require('../assets/images/padrao-quadrados-login.png');

// ---------------------------------------------------------------------
// AJUSTES RÁPIDOS DO CABEÇALHO (mexe só nestas constantes)
// ---------------------------------------------------------------------
// Tamanho do padrão de quadrados (largura = altura, é quadrado). Este valor
// define também a ALTURA do cabeçalho: a linha tem exactamente esta altura,
// por isso o elemento logo abaixo fica colado ao fundo do padrão.
const TAMANHO_PADRAO = 66;
// Espaço entre a barra de estado e o topo do padrão (0 = colado ao topo).
const ESPACO_TOPO = 0;
// O ficheiro do logótipo é um recorte justo (SEM margem transparente: o desenho
// toca nos quatro lados da imagem). Por isso NÃO se pode usar margem negativa
// para "ganhar" espaço - era isso que cortava o topo do logótipo. Para o logótipo
// + botão "Subscrição" caberem na altura do padrão, reduz-se o tamanho de ambos.
const LARGURA_LOGO = 100; // altura resultante ≈ 37dp
const AR_DO_LOGO = 0;
// Espaço entre o fundo do cabeçalho e o elemento seguinte, em TODOS os ecrãs
// (0 = colado). Os ecrãs já não têm margem própria por baixo do cabeçalho.
const ESPACO_ABAIXO = 0;

/**
 * Cabeçalho de marca partilhado pelos ecrãs de topo de cada separador
 * (Mbanje, Explorar, ...): logótipo Deeko + botão "Subscrição" à esquerda,
 * padrão de quadrados à direita. Fica sempre fora da área com scroll.
 */
export default function CabecalhoMarca({ navigation, accaoDireita = null }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.topo, { paddingTop: insets.top + ESPACO_TOPO }]}>
      <View style={styles.topoRow}>
        <View style={styles.marcaBloco}>
          <MarcaApp width={LARGURA_LOGO} style={styles.marca} />
          {/* Abre a subscrição: planos, pagamento e estado
              (ver screens/Subscricao/EcraSubscricao.js). */}
          <Pressable
            onPress={() => navigation.navigate(ROTAS.SUBSCRICAO)}
            style={styles.subscricaoBotao}
            accessibilityRole="button"
            accessibilityLabel="Subscrição">
            <Text style={[tipografia.caption, styles.subscricaoTexto]}>Subscrição</Text>
          </Pressable>
        </View>
        {/* Acção opcional (ex.: a roda dentada do perfil), logo à esquerda do padrão. */}
        {accaoDireita ? <View style={styles.accaoDireita}>{accaoDireita}</View> : null}
        <Image source={padraoQuadrados} style={styles.padrao} resizeMode="contain" accessibilityLabel="" />
      </View>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  // Sem padding à direita: o padrão de quadrados fica colado à margem do ecrã.
  // Sem padding à direita NEM em baixo: o padrão fica colado à margem direita
  // e ao elemento seguinte.
  topo: { paddingLeft: espacamento.lg, paddingRight: 0, paddingBottom: 0, marginBottom: ESPACO_ABAIXO, backgroundColor: cores.background },
  // Altura fixa = altura do padrão; o padrão ocupa-a toda (topo a fundo).
  topoRow: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', height: TAMANHO_PADRAO },
  marcaBloco: { alignItems: 'flex-start', justifyContent: 'center' },
  marca: { alignItems: 'flex-start', justifyContent: 'flex-start', marginVertical: -AR_DO_LOGO },
  // Botão compacto (antes: fonte 12, padding 12x5 e borda 1.5).
  subscricaoBotao: {
    marginTop: espacamento.xs,
    borderWidth: 1,
    borderColor: cores.primaryText,
    borderRadius: raio.full,
    paddingHorizontal: espacamento.sm,
    paddingVertical: 2,
  },
  subscricaoTexto: { color: cores.primaryText, fontFamily: tipografia.fontFamily.bold, fontSize: 10, lineHeight: 14, textTransform: 'uppercase', letterSpacing: 0.3 },
  padrao: { width: TAMANHO_PADRAO, height: TAMANHO_PADRAO },
  accaoDireita: { position: 'absolute', right: TAMANHO_PADRAO + espacamento.sm, bottom: espacamento.md },
});
