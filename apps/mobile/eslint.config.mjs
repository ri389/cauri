import { createConfig } from '@cauri/config/eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/**', '.expo/**', 'android/**', 'ios/**', 'expo-env.d.ts', '*.mjs', '*.mts'] },
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  reactHooks.configs.flat.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Event handlers (onPress) legitimately start promises.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
      // React Native renders numbers inside <Text> without String().
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
];
