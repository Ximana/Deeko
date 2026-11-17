import { createContext, useContext } from 'react';
import { Alert, Platform, ToastAndroid } from 'react-native';

/** Contexto partilhado pelos dois motores (real e demonstração) - ver ContextoPublicacoes.js. */
export const ContextoPublicacoes = createContext(null);

/** Aviso curto e não bloqueante (toast no Android; no iOS um alerta simples). */
export const avisoRapido = mensagem => {
  if (Platform.OS === 'android') ToastAndroid.show(mensagem, ToastAndroid.SHORT);
  else Alert.alert(mensagem);
};

export function usePublicacoes() {
  const ctx = useContext(ContextoPublicacoes);
  if (!ctx) throw new Error('usePublicacoes tem de ser usado dentro de <ProvedorPublicacoes>.');
  return ctx;
}
