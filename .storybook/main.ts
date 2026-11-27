import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/nextjs';

// Storybook 10 loads main.ts as ESM: no `require` / `__dirname`.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const config: StorybookConfig = {
  framework: {
    name: '@storybook/nextjs',
    options: {},
  },
  stories: ['../components/**/*.stories.@(ts|tsx|mdx)'],
  addons: [
    '@storybook/addon-a11y',
    '@storybook/addon-themes',
    '@storybook/addon-docs',
  ],
  staticDirs: ['../public'],
  webpackFinal: async (config) => {
    // Handle Node.js built-in modules for Storybook
    config.resolve = config.resolve || {};
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
      crypto: false,
      stream: false,
      util: false,
      buffer: false,
      events: false,
      path: false,
      child_process: false,
      os: false,
      http: false,
      https: false,
      zlib: false,
      url: false,
      assert: false,
      constants: false,
      querystring: false,
      punycode: false,
      vm: false,
      module: false,
      perf_hooks: false,
      async_hooks: false,
      cluster: false,
      dgram: false,
      dns: false,
      domain: false,
      readline: false,
      repl: false,
      string_decoder: false,
      sys: false,
      timers: false,
      tty: false,
      v8: false,
      worker_threads: false,
    };

    // Handle node: scheme imports and other problematic modules
    config.resolve.alias = {
      ...config.resolve.alias,
      'node:child_process': false,
      'node:fs': false,
      'node:path': false,
      'node:os': false,
      'node:crypto': false,
      'node:stream': false,
      'node:util': false,
      'node:buffer': false,
      'node:events': false,
      'node:url': false,
      'node:assert': false,
      'node:constants': false,
      'node:querystring': false,
      'node:punycode': false,
      'node:vm': false,
      'node:module': false,
      'node:perf_hooks': false,
      'node:async_hooks': false,
      'node:cluster': false,
      'node:dgram': false,
      'node:dns': false,
      'node:domain': false,
      'node:readline': false,
      'node:repl': false,
      'node:string_decoder': false,
      'node:sys': false,
      'node:timers': false,
      'node:tty': false,
      'node:v8': false,
      'node:worker_threads': false,
      // Mock PostHog for Storybook
      'posthog-js/react': path.resolve(__dirname, './mocks/posthog-react.js'),
      // Mock other problematic packages
      'posthog-js': path.resolve(__dirname, './mocks/posthog.js'),
      '@metamask/sdk': path.resolve(__dirname, './mocks/metamask-sdk.js'),
      '@react-native-async-storage/async-storage': path.resolve(__dirname, './mocks/async-storage.js'),
      // Mock Supabase to prevent jws/stream errors
      '@supabase/auth-helpers-react': path.resolve(__dirname, './mocks/supabase-auth-helpers-react.js'),
      '@supabase/supabase-js': path.resolve(__dirname, './mocks/supabase-js.js'),
      // Mock emotion for framer-motion
      '@emotion/is-prop-valid': path.resolve(__dirname, './mocks/emotion-is-prop-valid.js'),
      // Mock jws to prevent Node.js stream/util errors
      'jws': path.resolve(__dirname, './mocks/jws.js'),
    };

    return config;
  },
};

export default config;