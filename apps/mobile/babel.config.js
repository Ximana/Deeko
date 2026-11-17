module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // Necessário por causa do react-navigation (deve ser sempre o último plugin da lista)
    'react-native-reanimated/plugin',
  ].filter(() => {
    try {
      require.resolve('react-native-reanimated');
      return true;
    } catch (e) {
      return false;
    }
  }),
};
