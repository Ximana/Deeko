import React, { useMemo } from 'react';
import { View, ScrollView, Image, StyleSheet, Pressable, Alert, useWindowDimensions } from 'react-native';
import { Texto as Text, VistaFade, CabecalhoMarca, InterruptorMarca, FaixaParceiros } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { descreverErro } from '../../services/firebase';
import { ROTAS } from '../../navigation/rotas';

const ESPACO_ENTRE_QUADRADOS = 14;
// Altura de cada quadrado = largura × esta proporção (todos iguais).
const PROPORCAO_ALTURA = 0.52;

// Ícones dos quadrados: PNG brancos com fundo transparente, tirados do design
// de referência (src/assets/images/icone-beneficio-*.png). Como o quadrado é
// vermelho nos dois temas, o ícone branco serve claro e escuro.
const BENEFICIOS = [
  { chave: 'carteira', imagem: require('../../assets/images/icone-beneficio-carteira.png'), label: 'Carteira de pontos', rota: ROTAS.CARTEIRA_PONTOS },
  { chave: 'resgate', imagem: require('../../assets/images/icone-beneficio-resgate.png'), label: 'Resgate de Recompensa', rota: ROTAS.LOJA },
  { chave: 'parceiros', imagem: require('../../assets/images/icone-beneficio-parceiros.png'), label: 'Parceiros', rota: ROTAS.PARCEIROS },
  { chave: 'historico', imagem: require('../../assets/images/icone-beneficio-historico.png'), label: 'Histórico', rota: ROTAS.MEUS_RESGATES },
];

function QuadradoBeneficio({ item, largura, altura, onPress, styles }) {
  const lado = Math.round(altura * 0.5);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      style={({ pressed }) => [styles.quadrado, { width: largura, height: altura }, pressed && styles.quadradoPremido]}>
      <Text style={styles.quadradoTexto}>{item.label}</Text>
      <Image source={item.imagem} style={[styles.quadradoIcone, { width: lado, height: lado }]} resizeMode="contain" />
    </Pressable>
  );
}

/**
 * Aba Fezada: quadrados dos benefícios, preferência de notificações,
 * lema "JOIN THE MOVEMENT" e faixa de parceiros colada ao fundo.
 * Tudo segue o tema claro/escuro (ver theme/cores.js).
 */
export default function EcraFezada({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  // "Notificar-me de novos benefícios": preferência guardada no perfil (utilizadores/{uid}.preferencias).
  const { preferencias, definirPreferencia } = useAutenticacao();
  const notificar = preferencias.notificarBeneficios;
  const { width: larguraEcra } = useWindowDimensions();
  // Os 4 quadrados têm EXACTAMENTE o mesmo tamanho, calculado a partir do ecrã.
  const larguraQuadrado = Math.floor((larguraEcra - espacamento.lg * 2 - ESPACO_ENTRE_QUADRADOS) / 2);
  const alturaQuadrado = Math.round(larguraQuadrado * PROPORCAO_ALTURA);

  const alterarNotificar = valor => {
    definirPreferencia('notificarBeneficios', valor).catch(erro =>
      Alert.alert('Não foi possível guardar', descreverErro(erro).mensagem),
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca navigation={navigation} />
      <View style={styles.linhaSeparadora} />

      {/* O conteúdo cresce até ocupar o ecrã (faixa de parceiros ao fundo) e
          só faz scroll se o ecrã for demasiado pequeno. */}
      <ScrollView contentContainerStyle={styles.conteudo} showsVerticalScrollIndicator={false} bounces={false}>
        <View>
          <VistaFade style={styles.grelha}>
            {BENEFICIOS.map(item => (
              <QuadradoBeneficio
                key={item.chave}
                item={item}
                largura={larguraQuadrado}
                altura={alturaQuadrado}
                styles={styles}
                onPress={() => navigation.navigate(item.rota)}
              />
            ))}
          </VistaFade>

          <View style={styles.notificar}>
            <Text style={[tipografia.body, styles.notificarTexto]}>
              Notificar-me quando novos benefícios forem desbloqueados pelos parceiros.
            </Text>
            <InterruptorMarca
              valor={notificar}
              onChange={alterarNotificar}
              accessibilityLabel="Notificar-me quando novos benefícios forem desbloqueados"
            />
          </View>
        </View>

        <View>
          {/* Três linhas, como no desenho original. A folga em cima (paddingTop) e a altura de linha
              maior que o corpo da letra evitam que o topo do "J" e do "T" seja cortado (sobretudo no Android). */}
          <Text style={styles.lema}>JOIN{'\n'}THE{'\n'}MOVEMENT</Text>
          {/* Espaço reservado para os logótipos dos parceiros - por enquanto vazio.
              Para preencher: <FaixaParceiros parceiros={...} onAbrirParceiro={...} /> */}
          <FaixaParceiros />
        </View>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  // Linha fina clara por baixo do cabeçalho, de ponta a ponta.
  linhaSeparadora: { height: 2, backgroundColor: cores.textPrimary, opacity: 0.85 },
  conteudo: { flexGrow: 1, justifyContent: 'space-between', paddingTop: espacamento.xl },
  grelha: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg, rowGap: ESPACO_ENTRE_QUADRADOS,
  },
  quadrado: {
    borderRadius: raio.sm, backgroundColor: cores.primary,
    paddingHorizontal: 10, paddingTop: 10, overflow: 'hidden',
  },
  quadradoPremido: { opacity: 0.88 },
  quadradoTexto: {
    fontFamily: tipografia.fontFamily.extraBold, fontSize: 13, lineHeight: 16, color: cores.textOnPrimary,
    maxWidth: '68%',
  },
  quadradoIcone: { position: 'absolute', right: 8, bottom: 8 },
  notificar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: espacamento.lg,
    marginTop: espacamento.xl, gap: espacamento.lg,
  },
  notificarTexto: { flex: 1, color: cores.textPrimary, fontSize: 14, lineHeight: 18 },
  lema: {
    fontFamily: tipografia.fontFamily.extraBold, fontSize: 28, lineHeight: 36, color: cores.textPrimary,
    paddingHorizontal: espacamento.lg, paddingTop: 6, overflow: 'visible', marginTop: espacamento.xxl, marginBottom: espacamento.lg,
  },
});
