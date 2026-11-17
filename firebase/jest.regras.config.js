// Testes das regras do Firestore. Correm contra o EMULADOR (precisa de Java):
//   npm run test:regras
// (o comando liga o emulador, corre isto e desliga-o.)
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/regras-tests/**/*.test.js'],
  transform: {},
  testTimeout: 20000,
};
