jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-firebase/app', () => require('./firebaseFalso').app);
jest.mock('@react-native-firebase/auth', () => require('./firebaseFalso').auth);
jest.mock('@react-native-firebase/firestore', () => require('./firebaseFalso').firestore);
jest.mock('@react-native-firebase/functions', () => require('./firebaseFalso').functions);
// Envio de ficheiros para o Cloudinary: `fetch` falso (ver firebaseFalso.js).
// O FormData do React Native guarda as partes em `_parts` (aceita `{ uri, type, name }`); o do Node não.
global.FormData = class FormDataFalso {
  constructor() { this._parts = []; }
  append(chave, valor) { this._parts.push([chave, valor]); }
};
global.fetch = (...args) => require('./firebaseFalso').fetchFalso(...args);
jest.mock('@react-native-firebase/messaging', () => require('./firebaseFalso').messaging);
jest.mock('@react-native-firebase/installations', () => require('./firebaseFalso').installations);
jest.mock('@react-native-firebase/analytics', () => require('./firebaseFalso').analytics);
jest.mock('@react-native-firebase/crashlytics', () => require('./firebaseFalso').crashlytics);
jest.mock('@react-native-firebase/app-check', () => require('./firebaseFalso').appCheck);
jest.mock('@react-native-google-signin/google-signin', () => require('./firebaseFalso').google);
jest.mock('@invertase/react-native-apple-authentication', () => require('./firebaseFalso').apple);
// Módulo nativo importado pelo barrel de componentes (mapa): não é preciso nos testes.
jest.mock('@maplibre/maplibre-react-native', () => {
  const vazio = () => null;
  return { MapView: vazio, Camera: vazio, ShapeSource: vazio, LineLayer: vazio, PointAnnotation: vazio, UserLocation: vazio };
});
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn(), getString: jest.fn() }));
jest.mock('react-native-image-crop-picker', () => ({
  __esModule: true,
  default: { openPicker: jest.fn(), openCamera: jest.fn(), clean: jest.fn(async () => {}) },
}));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn(), launchCamera: jest.fn() }));
// Corta a cadeia components -> BarraActividadeEmCurso -> notificacaoActividade -> NavegadorRaiz (a app inteira).
jest.mock('./../src/services/notificacaoActividade', () => ({
  registarServicoPrimeiroPlano: jest.fn(),
  navegarParaActividade: jest.fn(),
  pedirPermissaoNotificacoes: jest.fn(async () => true),
  mostrarNotificacaoActividade: jest.fn(),
  actualizarNotificacaoActividade: jest.fn(),
  pararNotificacaoActividade: jest.fn(),
}));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(), default: () => null }));
jest.mock('react-native-bootsplash', () => ({ __esModule: true, default: { hide: jest.fn(async () => {}), isVisible: jest.fn(async () => false) } }));
