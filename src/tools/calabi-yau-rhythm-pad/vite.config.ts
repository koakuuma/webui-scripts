import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue()],
  base: './',
  resolve: {
    alias: {
      '@': resolve(__dirname, '../../')
    }
  },
  build: {
    assetsInlineLimit: 0,
    outDir: '../../../dist/calabi-yau-rhythm-pad',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: 'index.js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith('.txt')) return 'scores/[name][extname]'
          if (assetInfo.name === 'style.css') return 'index.css'
          return assetInfo.name || 'assets/[name].[ext]'
        }
      }
    }
  }
})
