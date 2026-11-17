import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { coresClaro, coresEscuro } from '../theme/cores';

const PREFERENCIA_TEMA_KEY = '@deeko/preferenciaTema';

// 'claro' | 'escuro' | 'sistema' - 'sistema' segue a definição do telemóvel.
const TEMAS_VALIDOS = ['claro', 'escuro', 'sistema'];

const ContextoTema = createContext(null);

export function ProvedorTema({ children }) {
  const esquemaSistema = useColorScheme(); // 'light' | 'dark' | null
  const [preferencia, setPreferencia] = useState('sistema');
  const [aCarregarPreferencia, setACarregarPreferencia] = useState(true);

  // Carrega a preferência guardada (se existir) assim que a app arranca.
  useEffect(() => {
    (async () => {
      try {
        const guardada = await AsyncStorage.getItem(PREFERENCIA_TEMA_KEY);
        if (guardada && TEMAS_VALIDOS.includes(guardada)) {
          setPreferencia(guardada);
        }
      } catch (erro) {
        // Sem preferência guardada ou erro a ler - segue com 'sistema'.
      } finally {
        setACarregarPreferencia(false);
      }
    })();
  }, []);

  const definirTema = useCallback(async novaPreferencia => {
    if (!TEMAS_VALIDOS.includes(novaPreferencia)) return;
    setPreferencia(novaPreferencia);
    try {
      await AsyncStorage.setItem(PREFERENCIA_TEMA_KEY, novaPreferencia);
    } catch (erro) {
      // Falha a guardar não deve impedir a troca de tema em memória.
    }
  }, []);

  // Tema efectivamente escuro? Depende da preferência e, se for 'sistema', do telemóvel.
  const escuro =
    preferencia === 'escuro' || (preferencia === 'sistema' && esquemaSistema === 'dark');

  const alternarTema = useCallback(() => {
    definirTema(escuro ? 'claro' : 'escuro');
  }, [escuro, definirTema]);

  const cores = escuro ? coresEscuro : coresClaro;

  const valor = useMemo(
    () => ({
      tema: escuro ? 'escuro' : 'claro',
      preferencia,
      escuro,
      cores,
      definirTema,
      alternarTema,
      aCarregarPreferencia,
    }),
    [escuro, preferencia, cores, definirTema, alternarTema, aCarregarPreferencia],
  );

  return <ContextoTema.Provider value={valor}>{children}</ContextoTema.Provider>;
}

export function useTema() {
  const ctx = useContext(ContextoTema);
  if (!ctx) {
    throw new Error('useTema deve ser usado dentro de um <ProvedorTema>');
  }
  return ctx;
}

export default ContextoTema;
