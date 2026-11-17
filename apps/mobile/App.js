/**
 * Deeko
 * App React Native (CLI, sem Expo) para práticas de exercício:
 * corrida/ciclismo/caminhada com pontos, níveis, desafios e componente social.
 */
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ProvedorAutenticacao } from './src/context/ContextoAutenticacao';
import { ProvedorActividades } from './src/context/ContextoActividades';
import { ProvedorActividadeEmCurso } from './src/context/ContextoActividadeEmCurso';
import { ProvedorPublicacoes } from './src/context/ContextoPublicacoes';
import { ProvedorNotificacoes } from './src/context/ContextoNotificacoes';
import { ProvedorSubscricao } from './src/context/ContextoSubscricao';
import { ProvedorTema, useTema } from './src/context/ContextoTema';
import NavegadorRaiz from './src/navigation/NavegadorRaiz';
import ErroBoundary from './src/components/ErroBoundary';

// Precisa de estar dentro do <ProvedorTema> para poder ler o tema activo
// e ajustar a barra de estado (ícones claros/escuros consoante o fundo).
function ConteudoApp() {
  const { cores, escuro } = useTema();
  return (
    <>
      <StatusBar
        barStyle={escuro ? 'light-content' : 'dark-content'}
        backgroundColor={cores.background}
      />
      <ProvedorAutenticacao>
        <ProvedorActividades>
          <ProvedorSubscricao>
            <ProvedorActividadeEmCurso>
              <ProvedorPublicacoes>
                <ProvedorNotificacoes>
                  <NavegadorRaiz />
                </ProvedorNotificacoes>
              </ProvedorPublicacoes>
            </ProvedorActividadeEmCurso>
          </ProvedorSubscricao>
        </ProvedorActividades>
      </ProvedorAutenticacao>
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ProvedorTema>
          <ErroBoundary>
            <ConteudoApp />
          </ErroBoundary>
        </ProvedorTema>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
