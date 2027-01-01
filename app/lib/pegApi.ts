// 汎用の /db の口の通信。GET /db/pegs (読む) と POST /db/ops (書く、ただ 1 つの書き込み口)
import type { DbOp, PegCategory, PegView } from './pegOps'

/**
 * 通信の失敗。retryable は «送り直せば通りうる» (圏外・タイムアウト・サーバ側の 5xx)。
 * 保存キューは retryable なら捨てずに積んだまま送り直し、そうでなければ (4xx の断り) 赤にして読み直す
 */
export class PegApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean
  ) {
    super(message)
    this.name = 'PegApiError'
  }
}

export const isRetryable = (error: unknown) =>
  !(error instanceof PegApiError) || error.retryable

// 通信が返ってこないまま止まらないよう、この時間で切って «送り直す» 側に倒す (番号の旧 API と同じ)
const TIMEOUT_MS = 15_000

async function request(path: string, token: string, body?: unknown) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`/api/db/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    })
  } catch {
    throw new PegApiError('通信できません (圏外・タイムアウト)', 0, true)
  } finally {
    clearTimeout(timer)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.ok) {
    throw new PegApiError(
      data?.error ?? `通信に失敗しました (${res.status})`,
      res.status,
      res.status === 0 || res.status >= 500 || res.status === 429
    )
  }
  return data
}

export async function fetchPegView(
  pegId: string,
  category: PegCategory,
  token: string
): Promise<PegView> {
  const data = await request(
    `pegs/${encodeURIComponent(pegId)}?category=${category}`,
    token
  )
  return data.view as PegView
}

/** 複数の peg を 1 回で (一覧・代表選び)。無い peg は入らない */
export async function fetchPegViews(
  pegIds: string[],
  category: PegCategory,
  token: string
): Promise<Record<string, PegView>> {
  const ids = pegIds.map(encodeURIComponent).join(',')
  const data = await request(`pegs?ids=${ids}&category=${category}`, token)
  return data.views as Record<string, PegView>
}

export async function postOp(op: DbOp, token: string): Promise<void> {
  await request('ops', token, op)
}
