import { h } from 'preact'
import Yomi from './Yomi'
import type { ComponentChildren } from 'preact'
import type { CardEntry, NumberEntry } from '../data/schema'
import { D3_LIST, PI_1000_DIGITS, YEAR_DATA } from '../data/constants'
import { cardPao, cardValues } from '../data/cards'
import { CardFace } from './CardFace'
import {
  isConcept,
  labelsOf,
  objectsOf,
  personsOf,
  workOf,
  type Candidate,
} from '../lib/choice'
import { ETYMOLOGY_DATA } from '../data/etymology'
import { getFfRows, isValidFfRow } from '../lib/ffQuiz'
import { danItems } from '../lib/kukuDan'
import { exprLeft, getKukuItems } from '../lib/kukuQuiz'
import { bakedLower, kukuParts } from '../lib/kukuRep'
import type { SlideDeck } from '../lib/slideDeck'
import { spellOut, wordSpeech } from '../lib/slideSpeech'
import { wordImage } from '../lib/wordImage'
import { YM_LIST, ymCodeOf } from '../lib/ymCode'
import { StructuredWord } from './TaggedWord'

// 各グループのデータを SlideDeck (問題面 → 答え面) に写す。
// 表示部品はここに閉じ、SlidePlayer には中身を意識させない。

// 数字・記号など短い問題面 (等幅・特大)。
const codeFace = (text: string) => <div class="slide-num">{text}</div>

// 文章の問題面 (出来事名など)。
const textFace = (main: string, sub?: string) => (
  <div class="slide-text">
    <span class="slide-word-main">{main}</span>
    {sub ? <span class="slide-word-kana">{sub}</span> : null}
  </div>
)

// 九九の答え面: 読みと、積までの式。式は問題面の続きとして読めるよう大きく出す
const kukuAnswerFace = (yomi: string, expr: string) => (
  <div class="slide-text">
    <span class="slide-word-main">{yomi}</span>
    <span class="slide-kuku-expr">{expr}</span>
  </div>
)

/** 答え面に出す 2 語: 本命 (人の先頭) と対抗 (物の先頭) */
const answerCands = (d: NumberEntry): (Candidate | undefined)[] => [
  personsOf(d)[0],
  objectsOf(d)[0],
]

const hasWord = (d: NumberEntry) => answerCands(d).some(Boolean)

function WordRow({ cand, isSub }: { cand: Candidate; isSub?: boolean }) {
  return (
    <div class={'slide-word-row' + (isSub ? ' sub' : '')}>
      {cand.imageUrl ? (
        <img
          class="slide-word-img"
          loading="lazy"
          {...wordImage(cand.imageUrl, 72, isConcept(cand))}
          alt={cand.word.text}
        />
      ) : null}
      <div class="slide-word-text">
        <span class="slide-word-main">
          <StructuredWord
            text={cand.word.text}
            work={workOf(cand)}
            labels={labelsOf(cand)}
          />
        </span>
        {cand.kana ? <Yomi class="slide-word-kana" kana={cand.kana} /> : null}
      </div>
    </div>
  )
}

/** 答え面の下の 人 / 物 の欄 (語をタグ付きの見た目で «、» で並べる) */
const TAG_GROUPS: [label: string, of: (d: NumberEntry) => Candidate[]][] = [
  ['人', personsOf],
  ['物', (d) => d.items.filter((item) => item.word.role !== 'person')],
]

// 数字 1 件ぶんの答え面 (代表語 2 つ + 人/物)。数字デッキと π デッキで共有する。
function NumberAnswer({ d }: { d: NumberEntry }) {
  const [first, second] = answerCands(d)
  return (
    <>
      <div class="slide-words">
        {first ? <WordRow cand={first} /> : null}
        {second ? <WordRow cand={second} isSub /> : null}
      </div>
      <div class="slide-tags">
        {TAG_GROUPS.map(([label, of]) => [label, of(d)] as const)
          .filter(([, cands]) => cands.length > 0)
          .map(([label, cands]) => (
            <div key={label} class="detail-chip">
              <span class="dc-label">{label}</span>
              <span class="dc-val">
                {cands.map((cand, i) => (
                  <span key={cand.id}>
                    {i > 0 ? '、' : null}
                    <StructuredWord
                      text={cand.word.text}
                      work={workOf(cand)}
                      labels={labelsOf(cand)}
                      short
                    />
                  </span>
                ))}
              </span>
            </div>
          ))}
      </div>
    </>
  )
}

// 数字 1 件ぶんの答え面の読み (代表語 2 つ)。
function numberAnswerSpeech(d: NumberEntry): string {
  return answerCands(d)
    .flatMap((c) => (c ? [wordSpeech(c.word.text, c.kana)] : []))
    .filter(Boolean)
    .join('、')
}

const SUIT_SPEECH: Record<string, string> = {
  S: 'スペード',
  H: 'ハート',
  C: 'クラブ',
  D: 'ダイヤ',
}
const RANK_SPEECH: Record<string, string> = {
  A: 'エース',
  T: '10',
  J: 'ジャック',
  Q: 'クイーン',
  K: 'キング',
}
const cardSpeech = (card: CardEntry) =>
  `${SUIT_SPEECH[card.suit] ?? ''}の${RANK_SPEECH[card.rank] ?? card.rank}`

const labeledRows = (rows: [label: string, value: ComponentChildren][]) => (
  <div class="slide-rows">
    {rows.map(([label, value]) => (
      <div key={label} class="slide-row">
        <span class="slide-row-label">{label}</span>
        <span class="slide-row-val">{value}</span>
      </div>
    ))}
  </div>
)

export function numberDeck(numbers: NumberEntry[]): SlideDeck {
  return {
    id: 'num',
    title: '数字 → 語 スライド',
    items: numbers.filter(hasWord).map((d) => ({
      id: d.num,
      prompt: codeFace(d.num),
      answer: <NumberAnswer d={d} />,
      bmKey: 'n:' + d.num,
      speech: { prompt: spellOut(d.num), answer: numberAnswerSpeech(d) },
    })),
  }
}

export function cardDeck(cards: CardEntry[]): SlideDeck {
  return {
    id: 'card',
    title: 'カード → PAO スライド',
    items: cards.map((card) => ({
      id: card.suit + card.rank,
      prompt: (
        <div class="slide-num">
          <CardFace c={card} />
        </div>
      ),
      answer: labeledRows(
        cardValues(card).map(([label, value]) => [label, value])
      ),
      bmKey: 'c:' + card.suit + card.rank,
      speech: {
        prompt: cardSpeech(card),
        answer: [...cardPao(card)]
          .sort((a, b) => b.score - a.score)
          .map((item) => item.cand.word.text)
          .join('、'),
      },
    })),
  }
}

// π は小数部を 3 桁ずつ区切って覚える (PiTab の 4択と同じ区切り)。
const PI_CHUNK = 3

export function piDeck(numbers: NumberEntry[]): SlideDeck {
  const byNum = new Map(numbers.map((d) => [d.num, d]))
  const decimals = PI_1000_DIGITS.slice(1)
  const chunkCount = Math.floor(decimals.length / PI_CHUNK)
  return {
    id: 'pi',
    title: 'π 桁位置 → 3桁 スライド',
    items: Array.from({ length: chunkCount }, (_, i) => {
      const start = i * PI_CHUNK
      const digits = decimals.slice(start, start + PI_CHUNK).join('')
      const entry = byNum.get(digits)
      return {
        id: String(i),
        prompt: textFace(`${start + 1}-${start + PI_CHUNK}桁`),
        answer: (
          <>
            {codeFace(digits)}
            {entry ? <NumberAnswer d={entry} /> : null}
          </>
        ),
        bmKey: 'n:' + digits,
        speech: {
          prompt: `${start + 1}から${start + PI_CHUNK}桁`,
          answer: [spellOut(digits), entry ? numberAnswerSpeech(entry) : '']
            .filter(Boolean)
            .join('。'),
        },
      }
    }),
  }
}

export function yearDeck(): SlideDeck {
  return {
    id: 'year',
    title: '出来事 → 年号 スライド',
    items: [...YEAR_DATA]
      .sort((a, b) => Number(a.year) - Number(b.year))
      .map((item) => ({
        id: String(item.no),
        prompt: textFace(item.event, item.desc),
        answer: codeFace(item.year),
        speech: { prompt: item.event, answer: `${item.year}年` },
      })),
  }
}

export function yearCodeDeck(): SlideDeck {
  return {
    id: 'd3',
    title: '年コード スライド',
    items: D3_LIST.map((xyz) => ({
      id: xyz,
      prompt: codeFace(xyz.slice(0, 2)),
      answer: codeFace(xyz[2]),
      speech: { prompt: spellOut(xyz.slice(0, 2)), answer: xyz[2] },
    })),
  }
}

/** YMコード (101〜412 → 0〜6)。年コードのスライドと同じ形。1・2 月は前の年で引く前提の値 (表と同じ) */
export function ymCodeDeck(): SlideDeck {
  return {
    id: 'ymcode',
    title: 'YMコード スライド',
    items: YM_LIST.map((num) => {
      const code = String(ymCodeOf(num)?.code ?? '')
      return {
        id: num,
        prompt: codeFace(num),
        answer: codeFace(code),
        speech: { prompt: spellOut(num), answer: code },
      }
    }),
  }
}

export function kukuDeck(): SlideDeck {
  return {
    id: 'kuku',
    title: '九九 式 → 読み スライド',
    items: getKukuItems().map((item) => ({
      id: item.expr,
      prompt: codeFace(exprLeft(item.expr)),
      // 答えは積まで: 上の句 (左辺の読み) + 下の句 (積の読み)
      answer: kukuAnswerFace(
        item.yomi,
        `${exprLeft(item.expr)}=${kukuParts(item).prod}`
      ),
      speech: {
        prompt: exprLeft(item.expr).replace('×', 'かける'),
        answer: `${item.prob}、${bakedLower(item)}`,
      },
    })),
  }
}

/**
 * 九九の 1 つの段 (×2 → ×9) のスライド。面と読み上げは全問のデッキと同じ。
 * id を段ごとに分け、OK の印を全問のデッキや別の段と混ぜない
 */
export function kukuDanDeck(ab: string): SlideDeck {
  const inDan = new Set(danItems(getKukuItems(), ab).map((item) => item.expr))
  const all = kukuDeck()
  return {
    id: `kuku-dan-${ab}`,
    title: `${ab}の段 スライド`,
    items: [...inDan].flatMap((expr) =>
      all.items.filter((item) => item.id === expr)
    ),
  }
}

export function gogenDeck(): SlideDeck {
  return {
    id: 'gogen',
    title: '語 → 語源 スライド',
    items: ETYMOLOGY_DATA.map((item) => ({
      id: item.word,
      prompt: textFace(item.word, item.kana),
      answer: <div class="slide-text slide-gogen">{item.origin}</div>,
      speech: { prompt: item.kana || item.word, answer: item.origin },
    })),
  }
}

export function ffDeck(): SlideDeck {
  return {
    id: 'ff',
    title: 'hex → 語 スライド',
    items: getFfRows()
      .filter(isValidFfRow)
      .map((row) => ({
        id: row.hex,
        prompt: codeFace(row.hex),
        answer: textFace(row.word || row.kana, `${row.read}・${row.bin}`),
        speech: {
          prompt: spellOut(row.hex),
          answer: wordSpeech(row.word, row.kana),
        },
      })),
  }
}
