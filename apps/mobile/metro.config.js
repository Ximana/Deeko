const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * Monorepo: o Metro só vigia esta pasta (apps/mobile). O back-office, as Functions e os pacotes
 * partilhados são projectos à parte e a app NÃO importa nada deles em tempo de execução: as
 * constantes partilhadas chegam por ficheiros gerados (packages/marca -> src/theme/marca.gerada.js).
 * Por isso não são precisos `watchFolders` nem `nodeModulesPaths`.
 */
const config = {};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
