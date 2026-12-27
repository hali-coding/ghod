import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const sha = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/**
 * Folds the script and styles into index.html, so the built app is one file that opens
 * straight from disk or from any static host. Also adds the content security policy:
 * the page may only talk to api.github.com, and only its own script may run.
 */
function singleFile(): Plugin {
  return {
    name: 'ghod-single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      let page = String(html.source);
      let script = '';
      let styles = '';
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          script += file.code.replaceAll('</script', '<\\/script');
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          styles += file.source;
          delete bundle[name];
        }
      }
      page = page
        .replace(/<script type="module"[^>]*><\/script>/, '')
        .replace(/<link rel="stylesheet"[^>]*>/, '');
      const policy = [
        "default-src 'none'",
        `script-src ${sha(script)}`,
        "style-src 'unsafe-inline'",
        'font-src data:',
        'img-src data: https://avatars.githubusercontent.com',
        'connect-src https://api.github.com',
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ');
      page = page
        .replace(
          '</head>',
          () =>
            `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<style>${styles}</style>\n</head>`,
        )
        .replace('</body>', () => `<script type="module">${script}</script>\n</body>`);
      html.source = page;
    },
  };
}

export default defineConfig({
  plugins: [react(), singleFile()],
  build: {
    // At the top of the repo, where deploy.yml and its rollbacks look for it.
    outDir: '../dist',
    emptyOutDir: true,
    assetsInlineLimit: 1_000_000,
    cssCodeSplit: false,
    modulePreload: false,
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
});
