import React, { useMemo } from 'react';
import { View, StyleSheet, Image } from 'react-native';
import Text from './Texto';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

const ilustracaoGeral = require('../assets/images/ilustracao-vazio-geral.png');
const ilustracaoSocial = require('../assets/images/ilustracao-vazio-social.png');
const ilustracaoRecompensas = require('../assets/images/ilustracao-vazio-recompensas.png');

// Mapa do `icon` (Feather, já usado pelos 8 ecrãs que chamam
// <EstadoVazio icon="..." />) para a ilustração temática certa. Assim,
// nenhum desses ecrãs precisa de mudar - continuam a passar o `icon` que
// já tinham, e é este componente que decide a imagem.
// Qualquer ícone fora deste mapa cai na ilustração genérica (`ilustracaoGeral`).
const ILUSTRACAO_POR_ICONE = {
  users: ilustracaoSocial,
  'user-check': ilustracaoSocial,
  activity: ilustracaoSocial,
  gift: ilustracaoRecompensas,
  award: ilustracaoRecompensas,
};

export default function EstadoVazio({ icon = 'inbox', title, description, action = null }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const ilustracao = ILUSTRACAO_POR_ICONE[icon] ?? ilustracaoGeral;
  return (
    <View style={styles.container}>
      <Image source={ilustracao} style={styles.ilustracao} resizeMode="contain" />
      <Text style={[tipografia.h3, styles.title]}>{title}</Text>
      {description ? (
        <Text style={[tipografia.body, styles.description]}>{description}</Text>
      ) : null}
      {action}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', padding: espacamento.xxl },
  ilustracao: { width: 160, height: 160, marginBottom: espacamento.md },
  title: { textAlign: 'center', marginBottom: espacamento.xs },
  description: {
    textAlign: 'center',
    color: cores.textSecondary,
    marginBottom: espacamento.lg,
  },
});
