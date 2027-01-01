/// <reference types="vite-plugin-pwa/client" />
import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { listenWriteQueue, writeQueue } from './lib/writeQueue'
import { pegQueue } from './lib/pegQueue'
import { imageSaveQueue } from './lib/imagePicker'
import { imageStore } from './lib/imageStore'
import { isTestScreenOpen, subscribeTestScreens } from './lib/testScreens'
import './style.css'

// 前回送り切れなかった書き込み (端末に残したキュー) を、どの画面を開いても続きから送る
const queue = writeQueue()
const dbQueue = pegQueue()
const imageQueue = imageSaveQueue()

// ---- PWA の更新 ----
// 新しい版を探すのは起動したときだけ (sw.js 約 2 KB を 1 回)。開いている間に
// 裏で探しに行くことはしない。
// 見つかったら、保存待ちを全部送り終えてから入れ替える (送っている最中に再読み込み
// しない。キューは端末にも残すので、閉じても失われない)。
// テストの画面が開いている間も待つ (読み込み直すと答えた分が消える。起動してすぐ
// テストを始めると、新しい版の取得が済むのはテストの途中になる)
let waiting = false
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (waiting) return
    waiting = true
    const apply = () => {
      // 画像の保存キューも待つ (送っている最中に入れ替えると、続きは次の起動まで送られない)
      if (
        queue.pendingCount() > 0 ||
        dbQueue.pendingCount() > 0 ||
        imageQueue.pendingCount() > 0
      ) {
        return false
      }
      if (isTestScreenOpen()) return false
      void updateSW(true)
      return true
    }
    if (apply()) return
    const stopNumbers = listenWriteQueue({
      onChange: () => {
        if (apply()) stop()
      },
    })
    const stopPegs = dbQueue.store.subscribe(() => {
      if (apply()) stop()
    })
    const stopImages = imageStore.subscribe(() => {
      if (apply()) stop()
    })
    const stopTests = subscribeTestScreens(() => {
      if (apply()) stop()
    })
    const stop = () => {
      stopNumbers()
      stopPegs()
      stopImages()
      stopTests()
    }
  },
})

render(<App />, document.getElementById('app')!)
