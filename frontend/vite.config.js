import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const rawTarget = (env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000').trim()
  let proxyTarget = 'http://127.0.0.1:8000'
  try {
    const parsed = new URL(rawTarget)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      proxyTarget = parsed.origin
    }
  } catch {
    proxyTarget = 'http://127.0.0.1:8000'
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        // Proxy only the backend API prefix; do not proxy arbitrary external URLs.
        '/api/v1': {
          target: proxyTarget,
          changeOrigin: false,
        },
      },
    },
  }
})
