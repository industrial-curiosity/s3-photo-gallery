const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
    {
        ignores: [
            ".gallery-build/**",
            "cdk.out/**",
            "static-website/**",
            "lib/**/*.js",
        ],
    },
    js.configs.recommended,
    {
        files: ["tools/browser-check.mjs"],
        languageOptions: { globals: globals.browser },
    },
    {
        languageOptions: {
            ecmaVersion: 2022,
            globals: globals.node,
            sourceType: "module",
        },
        rules: {
            // Add any root-specific rules here
        },
    },
];
