import tseslint from 'typescript-eslint';
export default [
  { ignores: ['dist/**', 'node_modules/**', '.tooling/**'] },
  ...tseslint.configs.recommended,
  { files: ['src/**/*.ts'], rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
];
