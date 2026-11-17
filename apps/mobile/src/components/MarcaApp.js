import React, { useMemo } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { useTema } from '../context/ContextoTema';

// Logótipo oficial Deeko ("deeko. sport"). Duas versões prontas - o componente escolhe
// sozinho consoante o tema activo (preto sobre claro, branco sobre escuro).
// Para actualizar o desenho no futuro, ver docs/INSTRUCOES_IMAGENS.md.
const logoPreto = require('../assets/images/logo-deeko-app-preto.png');
const logoBranco = require('../assets/images/logo-deeko-app-branco.png');
// Proporção real do ficheiro (altura ÷ largura), para nunca distorcer o logótipo.
const PROPORCAO_LOGO = 0.3712;

/**
 * Marca da app - o logótipo "Deeko" (com fundo transparente), dimensionado
 * pela largura. Usado nos ecrãs de autenticação e sempre que for preciso
 * reforçar a marca.
 */
export default function MarcaApp({ width = 160, style, corFixa = null }) {
  const { escuro } = useTema();
  // `corFixa` ('preto' | 'branco') ignora o tema activo - usado, por
  // exemplo, no ecrã "Começar", onde o logo é sempre preto.
  const usarBranco = corFixa ? corFixa === 'branco' : escuro;
  const styles = useMemo(() => criarEstilos(), []);
  return (
    <View style={[styles.wrap, style]}>
      <Image
        source={usarBranco ? logoBranco : logoPreto}
        style={{ width, height: width * PROPORCAO_LOGO }}
        resizeMode="contain"
        accessibilityLabel="Deeko"
      />
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
});
