const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'commonjs',
            globals: {
                ...globals.node,
            },
        },
        rules: {
            'no-unused-vars': ['warn', { caughtErrors: 'none' }],
            'no-console': 'off',
        },
    },
    {
        ignores: ['node_modules/**', 'logs/**', 'data/**'],
    },
];
