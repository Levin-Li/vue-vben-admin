import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// 测试入口只加载真实编辑器，避免宿主菜单、业务模块和网络请求干扰。
export default defineConfig({
  plugins: [vue()],
  appType: 'mpa',
  optimizeDeps: {entries: ['rbac-performance.html']},
  resolve: {dedupe: ['vue']},
  server: {host: '127.0.0.1', port: 15673, strictPort: true},
});
