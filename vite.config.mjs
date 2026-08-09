import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'editor',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: { rollupOptions: { input: { main: 'index.html', reference: 'reference.html' } } },
})
