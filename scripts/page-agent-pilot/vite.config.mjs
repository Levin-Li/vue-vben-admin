import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  resolve: {
    conditions: ['module', 'browser', 'development'],
    dedupe: ['vue'],
  },
  server: { host: '127.0.0.1', port: 5797, strictPort: true },
  plugins: [
    {
      name: 'pilot-only-panel',
      enforce: 'pre',
      transform(source, id) {
        if (!id.endsWith('/app/ai-agent/agent-panel.vue')) return;
        if (!source.includes('await runAgentTurn('))
          this.error('助手入口已变化');
        return source
          .replace(
            '<script lang="ts" setup>',
            `<script lang="ts" setup>\nimport { pilotTurn } from '${here}pilot.ts';`,
          )
          .replace('await runAgentTurn(', 'await pilotTurn(');
      },
    },
    vue(),
  ],
});
