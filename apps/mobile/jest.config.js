module.exports = {
  preset: 'react-native',
  // As Functions, o back-office e as regras vivem fora desta pasta (monorepo): aqui só correm os testes da app.
  testPathIgnorePatterns: ['/node_modules/'],
  // Pacotes que vêm em ESM e precisam de ser transformados pelo Babel.
  transformIgnorePatterns: [
    // As Functions (firebase/functions, fora desta pasta) são CommonJS puro de Node: os testes de paridade só as
    // `require`m e NÃO devem passar pelo Babel da app (injectaria helpers de @babel/runtime que ali não existem).
    '/firebase/functions/',
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|react-native-vector-icons|@react-navigation)/)',
  ],
  setupFiles: ['<rootDir>/test-utils/configurar.js'],
};
