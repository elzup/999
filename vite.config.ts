import { defineConfig, type PluginOption } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execSync } from 'node:child_process'

// 動いている版 (設定 > タブ の一番上に出す)。PWA は端末に古い版を持ち続けることがあり、
// «デプロイされていないのか / 端末が古いのか» を画面から見分けられるようにする
function buildStamp() {
  const env = process.env.GITHUB_SHA || process.env.COMMIT_SHA || ''
  let sha = env.slice(0, 7)
  if (!sha) {
    try {
      sha = execSync('git rev-parse --short HEAD').toString().trim()
    } catch {
      sha = 'unknown'
    }
  }
  return { sha, builtAt: new Date().toISOString() }
}

// dev 専用: 本番は認証付き Cloud Function が配信する私的データを、
// ローカルファイルから (emulator 無し・認証不要で) 返すミドルウェア。
// build には一切含まれない (apply: 'serve')。
function devPrivateApi(): PluginOption {
  const files: Record<string, string> = {
    '/api/app/data': 'private/data.json',
    '/api/app/stats': 'src/visualize-words.data.json',
  }
  return {
    name: 'dev-private-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0]
        const file = files[path]
        if (!file) return next()
        try {
          const body = readFileSync(resolve(process.cwd(), file), 'utf8')
          res.setHeader('content-type', 'application/json')
          res.setHeader('cache-control', 'no-store')
          res.end(body)
        } catch {
          res.statusCode = 500
          res.end('{"error":"private_data_unavailable — run `nr build:data`"}')
        }
      })
    },
  }
}

// web 版の画像コンソール (D-0073)。手元の console/ をそのまま /console/ に載せる。
// 通信先は app.js が場所で切り替える (/console/ なら認証付きの /api/console/*)
function consolePages(): PluginOption {
  return {
    name: 'console-pages',
    apply: 'build',
    generateBundle() {
      const read = (name: string) =>
        readFileSync(resolve(process.cwd(), 'console', name), 'utf8')
      // app.js を版ごとに読み直させる (console/build-static.js と同じ)
      const ver = Date.now()
      const html = read('index.html').replace('./app.js', `./app.js?v=${ver}`)
      this.emitFile({
        type: 'asset',
        fileName: 'console/index.html',
        source: html,
      })
      for (const name of ['app.js', 'icons.js'])
        this.emitFile({
          type: 'asset',
          fileName: `console/${name}`,
          source: read(name),
        })
    },
  }
}

export default defineConfig({
  logLevel: 'warn',
  define: {
    __BUILD__: JSON.stringify(buildStamp()),
  },
  server: {
    proxy: {
      // 合意した ER の画面 (peg.html) は手元のエミュレータを使う (scripts/db5-dev)。/api より先に置く
      '/api/v5': {
        target: 'http://127.0.0.1:8790',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/api': {
        target: 'http://127.0.0.1:5001/anoz-memosupo/asia-northeast1/api',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  plugins: [
    devPrivateApi(),
    consolePages(),
    preact(),
    VitePWA({
      // 更新の当て方は main.tsx が決める (保存待ちを送り終えてから入れ替える)
      registerType: 'prompt',
      includeAssets: [
        'favicon.ico',
        'apple-touch-icon.png',
        'android-chrome-*.png',
      ],
      manifest: {
        name: '999 暗記',
        short_name: '999',
        description: '数字・年号・カード暗記アプリ',
        theme_color: '#0f1117',
        background_color: '#0f1117',
        display: 'standalone',
        icons: [
          {
            src: '/android-chrome-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // ttf は同梱の等幅フォント (オフラインでも数字の字形を揃える)
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,ttf}'],
        // /console/ はアプリの SW に抱えさせない。抱えると版が上がっても古い画面が出続ける
        globIgnores: ['console/**'],
        // 辞書は静的配信しない (認証付き /api/app/data)。
        // /api/** は SW でキャッシュせず、常にネットワーク (no-store) に委ねる。
        // /console/ はアプリの index.html に落とさず、別ページとして開く
        navigateFallbackDenylist: [/^\/api\//, /^\/console\//],
      },
    }),
  ],
  resolve: {
    // 規則表を fs ではなくバンドルから読む版に差し替える (src/rule-tsv.js の先頭)
    alias: [
      {
        find: /^\.\/rule-tsv\.js$/,
        replacement: resolve(process.cwd(), 'src/rule-tsv.browser.js'),
      },
    ],
  },
  root: '.',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
