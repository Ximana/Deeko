/**
 * @format
 */
import 'react-native-gesture-handler';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registarServicoPrimeiroPlano } from './src/services/notificacaoActividade';
import { registarTratadorSegundoPlano } from './src/services/notificacoesPush';
import { criarCanaisNotificacao } from './src/services/notificacoesCanais';
import { iniciarFirebase, iniciarAppCheck, iniciarTelemetria, ambienteActual, sondarEmuladores } from './src/services/firebase';

// Antes de qualquer ecrã: idioma dos emails, emuladores (dev) e Google Sign-In.
iniciarFirebase();
// Só em dev com `backend: 'emuladores'`: avisa no log se os emuladores não estiverem a correr.
sondarEmuladores();
// App Check (prova que o pedido vem da nossa app) e telemetria (Analytics +
// Crashlytics, respeitando a escolha do utilizador). Nenhum bloqueia o arranque;
// o contexto de autenticação espera pelo App Check antes do 1.º pedido.
iniciarAppCheck();
iniciarTelemetria(ambienteActual());

// Tem de ser registado aqui, fora da árvore de componentes React, para
// o Android conseguir arrancar o serviço em primeiro plano mesmo que a
// app tenha sido morta e seja acordada só pela notificação/localização.
registarServicoPrimeiroPlano();

// Fase 8 - push: o handler de segundo plano do FCM também tem de ser registado aqui, e os canais do Android
// têm de existir ANTES de chegar a primeira notificação (o servidor indica o canal em cada push).
registarTratadorSegundoPlano();
criarCanaisNotificacao();

AppRegistry.registerComponent(appName, () => App);
