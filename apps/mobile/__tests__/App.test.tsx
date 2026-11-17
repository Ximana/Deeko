/**
 * @format
 */

import 'react-native';
import 'react-native-gesture-handler/jestSetup';
import React from 'react';
import App from '../App';

// Módulos nativos que não existem no ambiente de teste (o resto dos mocks está em test-utils/configurar.js).
jest.mock('react-native-safe-area-context', () => {
  const R = require('react');
  const { View } = require('react-native');
  const zero = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    SafeAreaView: View,
    SafeAreaInsetsContext: R.createContext(zero),
    useSafeAreaInsets: () => zero,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
    initialWindowMetrics: { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: zero },
  };
});

jest.mock('@react-native-community/geolocation', () => ({ __esModule: true, default: { getCurrentPosition: jest.fn(), watchPosition: jest.fn(), clearWatch: jest.fn(), setRNConfiguration: jest.fn(), requestAuthorization: jest.fn() } }));

// Note: import explicitly to use the types shipped with jest.
import {it} from '@jest/globals';

// Note: test renderer must be required after react-native.
import renderer from 'react-test-renderer';

it('renders correctly', async () => {
  jest.useFakeTimers();
  let arvore: renderer.ReactTestRenderer;
  await renderer.act(async () => {
    arvore = renderer.create(<App />);
  });
  // Desmonta para parar animações/temporizadores antes de o ambiente de teste ser destruído.
  await renderer.act(async () => {
    arvore.unmount();
  });
  jest.useRealTimers();
});
