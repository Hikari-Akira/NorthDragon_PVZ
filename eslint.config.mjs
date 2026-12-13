import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['out/**', 'dist/**', 'dist-electron/**', 'release/**', 'node_modules/**']
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports' }
      ],
      'no-console': 'off'
    }
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/render/*',
                '**/ui/*',
                '**/app/*',
                '**/electron/*',
                'electron',
                'electron/*'
              ],
              message: 'src/core/ must stay pure and cannot import render, ui, app, or electron modules.'
            }
          ]
        }
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'window',
          message: 'src/core/ must not access browser globals (window).'
        },
        {
          name: 'document',
          message: 'src/core/ must not access DOM globals (document).'
        },
        {
          name: 'localStorage',
          message: 'src/core/ must not access localStorage.'
        }
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'src/core/ must use the seeded RNG instead of Math.random().'
        }
      ]
    }
  }
);
