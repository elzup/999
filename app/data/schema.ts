import { z } from 'zod'
import { DeliveredSchema } from '../lib/delivered'

import type { NumberView } from '../lib/numberView'

/**
 * 番号 1 件 (3 桁) と日付 1 件 (月 + 日 2 桁)。DB の割り当てを構造化した形のまま持つ (D-0367)。
 * 形は番号の見え方 (NumberView) そのもの。配信データの db から端末で作る (app/lib/delivered.ts)
 */
export type NumberEntry = NumberView

/** 日付 1 件。形は番号と同じ (num が日付キー) */
export type DateEntry = NumberView

export type { CardEntry } from '../lib/cardView'

export const TierBucketSchema = z.object({
  core: z.array(z.string()).default([]),
  sub: z.array(z.string()).default([]),
  bad: z.array(z.string()).default([]),
})

export const RulesDataSchema = z.object({
  singleByDigit: z.record(z.string(), TierBucketSchema),
  doubleMatrix: z.array(z.array(z.array(z.string()))),
  longMatrix: z.array(z.array(z.array(z.string()))),
  weights: z.record(z.string(), z.number()),
})

export type RulesData = z.infer<typeof RulesDataSchema>

export const AppDataSchema = z.object({
  /** DB の語と割り当て。番号・日付はここから作る (app/lib/delivered.ts) */
  db: DeliveredSchema,
  rules: RulesDataSchema.optional(),
  /** タグの表示名 (res → アトリエ)。short_title、無ければ title (src/data/tags*.json = シートの tags タブ) */
  tagNames: z.record(z.string(), z.string()).optional(),
  /** タグの正式名 (シートの tags タブの title)。グループ画面のタグのカードで使う */
  tagTitles: z.record(z.string(), z.string()).optional(),
  // 私的データ。公開バンドルではなくこの payload で届く
  ff: z.array(z.record(z.string(), z.unknown())).optional(),
  kuku: z.array(z.record(z.string(), z.unknown())).optional(),
})

export type AppData = z.infer<typeof AppDataSchema>

export const RecordSchema = z.object({
  date: z.string(),
  score: z.number(),
  total: z.number(),
  time: z.number(),
  mode: z.enum(['check', 'train']).optional(),
})

export type Record = z.infer<typeof RecordSchema>

export const CardStatSchema = z.object({
  attempts: z.number().default(0),
  wrong: z.number().default(0),
  totalTime: z.number().default(0),
  /** totalTime に入れた回数 (ハズレ値を除く) */
  timed: z.number().optional(),
  trainTime: z.number().optional(),
  trainCount: z.number().optional(),
})

export type CardStat = z.infer<typeof CardStatSchema>

export const CardStatsSchema = z.record(z.string(), CardStatSchema)

export type CardStats = z.infer<typeof CardStatsSchema>

/** 九九 1 問の答え 1 回の印。正答でも遅ければ slow */
export const KukuMarkSchema = z.enum(['ok', 'slow', 'ng'])

export type KukuMark = z.infer<typeof KukuMarkSchema>

// 九九 1 問 (キーは左辺 "27x4") の成績。時間の扱いはカードの選択テスト (CardStat) と同じ
export const KukuStatSchema = z.object({
  attempts: z.number().default(0),
  wrong: z.number().default(0),
  /** 回答時間の合計 (ms)。ハズレ値と時間の無い回答は入れない */
  totalTime: z.number().default(0),
  /** totalTime に入れた回数 */
  timed: z.number().default(0),
  /** 直近の答え (古い → 新しい) */
  recent: z.array(KukuMarkSchema).default([]),
})

export type KukuStat = z.infer<typeof KukuStatSchema>

export const KukuStatsSchema = z.record(z.string(), KukuStatSchema)

export type KukuStats = z.infer<typeof KukuStatsSchema>

/** 段のテストの出す順 */
export const KukuDanOrderSchema = z.enum(['order', 'random'])

export type KukuDanOrder = z.infer<typeof KukuDanOrderSchema>

export const CardTrainSettingsSchema = z.object({
  groupSize: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(2),
  direction: z.enum(['right', 'left']).default('right'),
})

export type CardTrainSettings = z.infer<typeof CardTrainSettingsSchema>

export const YearItemSchema = z.object({
  no: z.number(),
  year: z.string(),
  event: z.string(),
  desc: z.string(),
})

export type YearItem = z.infer<typeof YearItemSchema>
