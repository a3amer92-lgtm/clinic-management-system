import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/clinic-management-system/',
  plugins: [react()],
})