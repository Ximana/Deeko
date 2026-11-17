import React, { useEffect, useMemo, useState } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import Icone from './Icone';
import { raio } from '../theme';
import { useTema } from '../context/ContextoTema';

const ICONE_TIPO = { CORRIDA: 'trending-up', CICLISMO: 'wind', CAMINHADA: 'map-pin' };

/**
 * Banner/imagem de um evento. Sem imagem (ou se falhar a carregar) mostra um
 * bloco suave com o ícone do tipo de actividade. O tamanho vem do `style`
 * (ex.: `{ width: '100%', aspectRatio: 16 / 9 }` ou `{ width: 40, height: 40 }`).
 */
export default function BannerEvento({ uri, tipo = 'CORRIDA', tamanhoIcone = 26, style }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [uri]);

  return (
    <View style={[styles.caixa, style]}>
      {uri && !falhou ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFalhou(true)} />
      ) : (
        <Icone name={ICONE_TIPO[tipo] ?? 'calendar'} size={tamanhoIcone} color={cores.primaryDark} />
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  caixa: {
    backgroundColor: cores.primarySoft, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', borderRadius: raio.md,
  },
});
