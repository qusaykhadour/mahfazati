/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.cjs'],
  // Bound concurrent ts-jest workers on eight-core, 8 GB release hosts.
  // Keep all suites and their existing test timeouts intact.
  maxWorkers: 2,
  // الاختبارات تعيش بجانب الوحدات في src، وتحت plugins/ لاختبار إضافات Expo
  roots: ['<rootDir>/src', '<rootDir>/plugins'],
  testMatch: ['**/__tests__/**/*.test.ts?(x)'],
  moduleNameMapper: {
    '^react-native-reanimated$': '<rootDir>/src/__mocks__/reanimated.ts',
    '^react-native-gesture-handler$': '<rootDir>/src/__mocks__/react-native-gesture-handler.tsx',
    '^react-native$': 'react-native-web',
    '^expo-crypto$': '<rootDir>/src/__mocks__/expo-crypto.ts',
    '^expo-secure-store$': '<rootDir>/src/__mocks__/expo-secure-store.ts',
    '^@react-native-async-storage/async-storage$':
      '<rootDir>/src/__mocks__/async-storage.ts',
    '^react-native-safe-area-context$':
      '<rootDir>/src/__mocks__/safe-area-context.tsx',
    '^expo-linear-gradient$': '<rootDir>/src/__mocks__/linear-gradient.tsx',
    '^react-native-svg$': '<rootDir>/src/__mocks__/svg.tsx',
  },
};
