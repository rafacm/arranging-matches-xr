import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

// WebXR only works in a secure context, so by default the dev server runs over
// HTTPS (self-signed cert) and listens on the LAN so the Quest can reach it.
// Set HTTP=1 to serve plain HTTP instead (fine for localhost, e.g. with `adb reverse`).
const useHttps = !process.env.HTTP

export default defineConfig({
  plugins: [react(), ...(useHttps ? [basicSsl()] : [])],
  server: { host: true },
  preview: { host: true },
})
