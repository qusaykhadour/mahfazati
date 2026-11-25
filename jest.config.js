/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts?(x)'],
  moduleNameMapper: {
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
