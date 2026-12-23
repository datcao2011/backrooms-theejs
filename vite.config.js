import { defineConfig } from 'vite'

export default defineConfig({
  // Relative base so the built site works from any subpath
  // (e.g. GitHub Pages project sites at /backrooms-theejs/), not just /.
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true
  }
})
