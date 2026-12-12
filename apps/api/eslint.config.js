import { createConfig } from '@cauri/config/eslint';

export default [
  { ignores: ['src/generated/**'] },
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
];
