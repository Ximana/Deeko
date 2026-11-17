'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { firebase } from './firebase';
import { api } from './api';
import { CONFIGURADO } from './ambientes';
import { temAlgumPapel } from './permissoes';

/**
 * Sessão do back-office. "Login só para admins": depois de entrar, pergunta-se ao SERVIDOR
 * (`adminEu`, que lê os papéis ao vivo no Firebase Auth) e, sem nenhum papel, a sessão é fechada
 * já. As claims do token só servem para a interface - o servidor volta a verificar tudo.
 * estado: 'a_verificar' | 'sem_sessao' | 'autorizado' | 'sem_permissao'
 */
const Contexto = createContext(null);

const ERROS_LOGIN = {
  'auth/invalid-credential': 'Email ou palavra-passe incorrectos.',
  'auth/invalid-email': 'Email inválido.',
  'auth/user-disabled': 'Esta conta está desactivada.',
  'auth/too-many-requests': 'Demasiadas tentativas. Espera uns minutos.',
  'auth/network-request-failed': 'Sem ligação à internet.',
};

export function ProvedorAuth({ children }) {
  const [estado, setEstado] = useState(CONFIGURADO ? 'a_verificar' : 'sem_sessao');
  const [eu, setEu] = useState(null);

  useEffect(() => {
    if (!CONFIGURADO) return undefined;
    return onAuthStateChanged(firebase().auth, async utilizador => {
      if (!utilizador) {
        setEu(null);
        setEstado('sem_sessao');
        return;
      }
      setEstado('a_verificar');
      try {
        await utilizador.getIdToken(true); // claims actuais
        const dados = await api.eu();
        if (!temAlgumPapel(dados.papeis)) throw new Error('sem papel');
        setEu({ ...dados, nome: utilizador.displayName ?? dados.email });
        setEstado('autorizado');
      } catch (e) {
        setEu(null);
        // Conta sem papéis (ou erro): fecha a sessão para não ficar um token de utilizador comum à mão.
        if (e?.codigo === 'permission-denied' || e?.message === 'sem papel') {
          await signOut(firebase().auth).catch(() => {});
          setEstado('sem_permissao');
        } else {
          setEstado('sem_sessao');
        }
      }
    });
  }, []);

  const entrar = useCallback(async (email, senha) => {
    try {
      await signInWithEmailAndPassword(firebase().auth, email.trim(), senha);
    } catch (e) {
      throw new Error(ERROS_LOGIN[e?.code] ?? 'Não foi possível entrar. Tenta de novo.');
    }
  }, []);

  const sair = useCallback(() => signOut(firebase().auth), []);

  const recuperar = useCallback(async email => {
    // Resposta sempre igual: não revela se o email existe.
    await sendPasswordResetEmail(firebase().auth, email.trim()).catch(() => {});
  }, []);

  const valor = useMemo(() => ({ estado, eu, entrar, sair, recuperar }), [estado, eu, entrar, sair, recuperar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export const useAuth = () => useContext(Contexto);
