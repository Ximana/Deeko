import React, { useMemo, useState, useEffect } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

function iniciais(nome = '') {
  return nome
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase())
    .join('');
}

// `uri`: URL (foto vinda da API) OU imagem estática do projecto (resultado de
// `require(...)`, ver src/assets/images/perfis).
// `iconeSemFoto`: sem foto, mostra o ícone de utilizador em vez das iniciais.
export default function Avatar({ uri, nome = '', size = 48, ring = false, iconeSemFoto = false }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const dim = { width: size, height: size, borderRadius: size / 2 };
  // Foto que não carrega (sem rede, link partido) volta ao ícone/iniciais.
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [uri]);

  return (
    <View
      style={[
        styles.wrapper,
        dim,
        ring && styles.ring,
        ring && { width: size + 4, height: size + 4, borderRadius: (size + 4) / 2 },
      ]}>
      {uri && !falhou ? (
        <Image source={typeof uri === 'number' ? uri : { uri }} style={dim} onError={() => setFalhou(true)} />
      ) : (
        <View style={[dim, styles.placeholder]}>
          {iconeSemFoto ? (
            <Icone name="user" size={size * 0.5} color={cores.primaryDark} />
          ) : (
            <Text style={[tipografia.subtitle, { color: cores.primaryDark, fontSize: size * 0.36 }]}>
              {iniciais(nome) || '🙂'}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 2, borderColor: cores.primaryText, padding: 2 },
  placeholder: {
    backgroundColor: cores.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});