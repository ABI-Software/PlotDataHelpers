import path from 'path'
import {defineConfig} from 'vite'

// Builds the separate '@abi-software/plotdatahelpers/uplot' entry.
// Kept apart from vite.config.js so the main bundle is unaffected.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: path.resolve(__dirname, './src/uplot.js'),
      formats: ['es', 'cjs'],
      fileName: format => (format === 'es' ? 'uplot.js' : 'uplot.cjs')
    },
    rollupOptions: {
      external: ['uplot']
    }
  }
})
