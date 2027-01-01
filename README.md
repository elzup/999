# 999

メモリースポーツ（数字記憶競技）のための、かな → 3 桁数字 (000-999) 変換表作成支援ツール。

3 桁の数字それぞれに覚えやすい日本語の単語を割り当て、数字列を物語として記憶する「ナンバーシステム」の構築を効率化します。辞書の正本は Firestore の表 (pegs / assignments / words / works …) で、編集はアプリで行います。単語のエンコード品質スコアリング・完成度トラッキング・可視化を提供します。

## Scoring Rules

### Digit Mapping

Single / Double / Long の各テーブルとティア分類。

![Digit Mapping](docs/rules-map.png)

### Rule Type Analysis

Token Classification Flow と Position × Token Type マトリクス。

![Rule Type Analysis](docs/rules-sp.png)

### Decomposition Patterns

3 桁を作る代表的なかな構成パターンとスコアレンジ。

![Decomposition Patterns](docs/rules-decomposite.png)

## Scripts

```bash
nr dev         # 手元でアプリを開く (portless)
nr test        # テスト実行
nr deploy      # Function を本番に出す (画面は main への push で CI が出す)
nr score       # 単語スコアリング
nr stats:goro  # ゴロ割り当て分布統計 (docs/goro-stats.md) を生成
nr stats:crystal # 2 桁の結晶度
nr check:kana  # かなカバレッジチェック
nr check:digits # 桁数チェック
nr check:errors # エラーチェック
nr viz         # 単語ダッシュボード可視化HTML生成
nr lyrics      # 代表語の歌詞テキスト (lyrics/) を再生成
```

本番への出し方 (デプロイ・CI・アプリの更新の流れ) は [docs/deploy.md](docs/deploy.md)。

> score / check / viz / lyrics / stats はまだ手元の `src/data/words.tsv` (スプレッドシートの頃の写しで、2026-11-29 から更新していない) を読む。
> DB から読むように直すまでは結果が古い。

## Docs

- [かな数字対応表](docs/kana-number-table.md) - 対応表・桁数判定ルール・想起ツリー・スコア計算
- [ゴロ割り当て分布統計](docs/goro-stats.md) - `_YZ` / `XY_` / `X_Z` の 2 桁ゴロ分布（`nr stats:goro` で再生成）
