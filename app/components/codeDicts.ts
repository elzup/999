import type { CodeDict } from './CodeDictTab'
import { HEAD_EDGE, toCodeGroups } from './CodeGroups'
import { groupByEdge } from '../lib/yearMap'
import {
  THOUSAND_CODES,
  YEAR_MAX,
  YEAR_MIN,
  YYY_GROUPS,
  YYY_LIST,
  yyyCode,
} from '../lib/yyyCode'
import { HEADS, HEAD_LIST, classifyHead, headCode } from '../lib/headMap'

const THOUSAND_NOTE = Object.entries(THOUSAND_CODES)
  .map(([thousand, code]) => `${thousand}→${code}`)
  .join(' ・ ')

/** .YYY 辞書: 年の下3桁 YYY → コード 0〜6。年のコードは千の位のコードと足す */
export const YYY_DICT: CodeDict = {
  title: '下3桁',
  sub: `千の位 ${THOUSAND_NOTE} (${YEAR_MIN}〜${YEAR_MAX}年)`,
  list: YYY_LIST,
  groups: toCodeGroups(YYY_GROUPS),
  codeOf: Object.fromEntries(
    YYY_LIST.map((yyy) => [yyy, String(yyyCode(Number(yyy)))])
  ),
  hundreds: Array.from({ length: 10 }, (_, hundred) => hundred),
  imagesKey: 'yyyTab.images',
}

/** 400 マップ: 頭 (年頭 ÷ 4 の余り、0 は 4) + 年足 → 年のコード。足し算なしで引ける */
export const HEAD_DICT: CodeDict = {
  title: '400',
  sub: '頭 = 年頭 ÷ 4 の余り (0→4) ・ 19→3 20→4',
  list: HEAD_LIST,
  groups: toCodeGroups(groupByEdge(HEAD_LIST, classifyHead), HEAD_EDGE),
  codeOf: Object.fromEntries(HEAD_LIST.map((hxy) => [hxy, headCode(hxy)])),
  hundreds: HEADS,
  imagesKey: 'headTab.images',
}
