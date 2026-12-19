import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// `base: './'` gera caminhos relativos, para o build funcionar em
// qualquer subpasta de alojamento estático sem reconfiguração.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
