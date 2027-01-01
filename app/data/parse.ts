import { AppDataSchema } from './schema'
import type { AppData } from './schema'

/** /api/app/data の中身をバリデーション */
export function validateAppData(raw: unknown): AppData {
  return AppDataSchema.parse(raw)
}
