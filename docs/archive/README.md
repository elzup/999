# 古い文書 (アーカイブ)

今はもう使っていない仕組みを主題にした文書。経緯を追うために残す。今の動きはここに書かれていない。

| 文書 | 古くなった理由 | 今の情報の置き場 |
|---|---|---|
| [data-flow.md](data-flow.md) | Google スプレッドシートを中心にしたデータの流れ。シートは廃止した (D-0174) | 正本は DB。読み書きは Function (`functions/index.js`) |
| [db-structure.md](db-structure.md) | DB v4 (symbols / words / tags) を正本とした構造。2026-11-30 に Function は v5_ の表へ切り替えた (`DATA_SOURCE=v5`、D-0227 / D-0228) | v5 の表の定義は `src/db5/model.js` / `src/db5/tables.js`。毎晩のバックアップ (`db4Check`) は `functions/index.js` の説明 |
| [word-images-task.md](word-images-task.md) | 画像コンソール時代の画像取得の手順。`words.tsv` を毎日シートから上書きする前提 (日次同期は D-0012 で止め、コンソールは D-0158 で不要) | 画像はアプリから選ぶ |
| [2026-11-18-image-store-handover.md](2026-11-18-image-store-handover.md) | 2026-11-18 のクラウドへの 1 回きりの引き継ぎメモ (旧 `docs/handover/`) | — |

アーカイブした日: 2026-11-30
