import { defineConfig } from 'vite';
export default defineConfig({
  base: '/http-localhost-8080-/',
  build: { target: 'esnext', sourcemap: false }
});
