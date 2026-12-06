import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// Tout (modèles, sons, polices) est embarqué dans un seul index.html : le jeu marche hors ligne d'un double-clic.
export default defineConfig({
  base: './', publicDir: false,
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: { assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 20_000, target: 'es2022' },
});
