// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

import sitemap from '@astrojs/sitemap';

const siteUrl = process.env.SITE_URL || 'https://liuh886.github.io';
const rawBase =
  process.env.SITE_BASE !== undefined
    ? process.env.SITE_BASE
    : '/ccus-policy-hub';
const siteBase = rawBase === '/' ? '' : rawBase.replace(/\/+$/, '');

// https://astro.build/config
export default defineConfig({
  site: siteUrl,
  base: siteBase || '/',
  trailingSlash: 'always',
  server: {
    host: '127.0.0.1',
    port: 30000,
  },
  i18n: {
    defaultLocale: 'zh',
    locales: ['zh', 'en'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  vite: {
    // @ts-ignore
    plugins: [tailwindcss()],
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: 'zh',
        locales: {
          zh: 'zh-CN',
          en: 'en',
        },
      },
    }),
  ],
});
