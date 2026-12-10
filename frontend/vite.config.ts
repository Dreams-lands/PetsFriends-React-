import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

const BACKEND_UPLOADS_DIR = path.resolve(__dirname, '../backend/uploads')
const UPLOADS_MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

function createUploadsStaticMiddleware() {
  return (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }, next: () => void) => {
    const reqUrl = (req.url || '').split('?')[0]
    if (!reqUrl.startsWith('/uploads/')) {
      next()
      return
    }
    const relPath = decodeURIComponent(reqUrl.slice('/uploads/'.length))
    const resolved = path.resolve(BACKEND_UPLOADS_DIR, relPath)
    if (!resolved.startsWith(BACKEND_UPLOADS_DIR + path.sep)) {
      next()
      return
    }
    fs.stat(resolved, (err, stat) => {
      if (err || !stat.isFile()) {
        next()
        return
      }
      const ext = path.extname(resolved).toLowerCase()
      res.setHeader('Content-Type', UPLOADS_MIME_TYPES[ext] || 'application/octet-stream')
      fs.createReadStream(resolved).pipe(res as unknown as NodeJS.WritableStream)
    })
  }
}

function serveAndBundleUploadsPlugin(): Plugin {
  return {
    name: 'petsfriend-serve-uploads',
    configureServer(server) {
      server.middlewares.use(createUploadsStaticMiddleware())
    },
    configurePreviewServer(server) {
      server.middlewares.use(createUploadsStaticMiddleware())
    },
    closeBundle() {
      if (fs.existsSync(BACKEND_UPLOADS_DIR)) {
        const distUploads = path.resolve(__dirname, 'dist/uploads')
        fs.cpSync(BACKEND_UPLOADS_DIR, distUploads, { recursive: true })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    serveAndBundleUploadsPlugin(),
  ],
})
