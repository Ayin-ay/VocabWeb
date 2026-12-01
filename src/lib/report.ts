/**
 * 战绩板块：把「今天」和「这一周」那两格按天计数摆成一张可分享的竖版海报。
 * 只读 days 那一份档，自己不写任何存储；将来后端通了，同一格就是排行榜的 days 行。
 * 海报由 canvas 绘制，页面上看到的那张画布就是导出的那张图，不做第二次排版。
 */
import { accuracy, checkIn, DEFAULT_TARGET, nowKey, todayRow, weekKeys, weekRow } from './days'
import type { CheckIn, Days } from './days'

/** APK 直链、更新细则里的落款域名都是它，冻结：改了等于换了个下载地址 */
export const SITE_HOST = 'vocab-sprint-yc5z6ejvpmh.qoder.website'

export const POSTER_W = 1080
export const POSTER_H = 1350

export interface MetricRow {
  label: string
  unit: string
  today: number
  week: number
}

export interface PosterModel {
  /** 图上显示的昵称，没填就退成「一位同学」 */
  nick: string
  /** 2026-11-17 周二 */
  dateLabel: string
  /** 本周 11-16 周一 ~ 11-17 周二 */
  weekLabel: string
  /** 前两条是大字号，其余是小字号并排平分栏宽，绘制端按这个下标分工 */
  rows: MetricRow[]
  /** 签到徽章的两行文案，措辞在这里定，绘制端只管摆 */
  badge: { top: string; sub: string }
  check: CheckIn
  site: string
}

const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export const weekday = (key: string): string => WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()] ?? ''

/** 2026-11-17 → 11-17 */
const short = (key: string): string => key.slice(5)

/** 撤销多了能把某天算成负数，图上不许出现 -3 词 */
const count = (n: number): number => Math.max(0, Math.trunc(n) || 0)

export function posterModel(days: Days, nick: string, key: string = nowKey(), target: number = DEFAULT_TARGET): PosterModel {
  const t = todayRow(days, key)
  const w = weekRow(days, key)
  const check = checkIn(days, target, key)
  const keys = weekKeys(key)
  const from = keys[0] ?? key
  const to = keys[keys.length - 1] ?? key
  const row = (label: string, unit: string, today: number, week: number): MetricRow => ({
    label,
    unit,
    today: count(today),
    week: count(week)
  })
  const range = from === to ? `本周首日 ${short(to)} ${weekday(to)}` : `本周 ${short(from)} ${weekday(from)} ~ ${short(to)} ${weekday(to)}`
  return {
    nick: nick.trim().slice(0, 12) || '一位同学',
    dateLabel: `${key} ${weekday(key)}`,
    weekLabel: range,
    rows: [
      row('作答', '题', t.answered, w.answered),
      row('正确率', '%', accuracy(t), accuracy(w)),
      row('新增掌握', '词', t.mastered, w.mastered),
      row('沉淀通关', '词', t.deposited, w.deposited),
      row('借过', '词', t.passed, w.passed),
      row('2048 最高分', '分', t.best, w.best)
    ],
    badge: {
      top: check.hit ? '今日已签到' : `还差 ${check.need} 词签到`,
      sub: `连签 ${check.streak} 天 · 最长 ${check.best} 天`
    },
    check,
    site: SITE_HOST
  }
}

/* 配色照 styles.css 的 :root token：canvas 读不到 CSS 变量，改那边要同步这边 */
const C = {
  bg: '#f6f6f4',
  panel: '#ffffff',
  ink: '#1c1d21',
  ink2: '#5a5e68',
  line: '#e2e2dd',
  accent: '#2f5d50',
  soft: '#e4efe9'
}

const SANS = 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

const num = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',')

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 26)
  ctx.fillStyle = C.panel
  ctx.fill()
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  ctx.stroke()
}

function at(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left'): void {
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
}

/** 一个数字配它的单位，再在底下挂指标名。小字栏现在是四栏，字号按栏宽收过一档 */
function stat(ctx: CanvasRenderingContext2D, cx: number, baseline: number, value: number, unit: string, label: string, big: boolean): void {
  const vf = big ? `700 104px ${MONO}` : `600 48px ${MONO}`
  const uf = big ? `500 38px ${SANS}` : `500 26px ${SANS}`
  const lf = big ? `400 34px ${SANS}` : `400 24px ${SANS}`
  const txt = num(value)
  ctx.font = vf
  const vw = ctx.measureText(txt).width
  ctx.font = uf
  const uw = ctx.measureText(unit).width
  const gap = big ? 10 : 5
  const left = cx - (vw + gap + uw) / 2
  at(ctx, txt, left, baseline, vf, C.accent)
  at(ctx, unit, left + vw + gap, baseline, uf, C.ink2)
  at(ctx, label, cx, baseline + (big ? 52 : 40), lf, C.ink2, 'center')
}

/** 一张卡：标题 + 两个大数 + 三个小数 */
function panel(ctx: CanvasRenderingContext2D, y: number, title: string, sub: string, rows: MetricRow[], pick: 'today' | 'week'): void {
  const h = 440
  const x = 48
  const w = POSTER_W - x * 2
  box(ctx, x, y, w, h)
  at(ctx, title, x + 44, y + 66, `600 44px ${SANS}`, C.ink)
  at(ctx, sub, x + w - 44, y + 66, `400 30px ${SANS}`, C.ink2, 'right')

  const inner = w - 88
  rows.slice(0, 2).forEach((r, i) => {
    stat(ctx, x + 44 + (inner / 2) * (i + 0.5), y + 208, r[pick], r.unit, r.label, true)
  })
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + 44, y + 272)
  ctx.lineTo(x + w - 44, y + 272)
  ctx.stroke()
  const small = Math.max(1, rows.length - 2)
  rows.slice(2).forEach((r, i) => {
    stat(ctx, x + 44 + (inner / small) * (i + 0.5), y + 356, r[pick], r.unit, r.label, false)
  })
}

export function drawPoster(ctx: CanvasRenderingContext2D, m: PosterModel): void {
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, POSTER_W, POSTER_H)

  ctx.fillStyle = C.accent
  ctx.fillRect(0, 0, POSTER_W, 214)
  at(ctx, '词力2048 · 学习战绩', 64, 112, `700 56px ${SANS}`, '#ffffff')
  at(ctx, m.nick, 64, 174, `400 34px ${SANS}`, 'rgba(255,255,255,0.78)')

  // 签到徽章贴在色带右侧：晒图的人第一眼看的就是这一枚
  ctx.font = `600 34px ${SANS}`
  const topW = ctx.measureText(m.badge.top).width
  ctx.font = `400 26px ${SANS}`
  const subW = ctx.measureText(m.badge.sub).width
  const pad = 28
  const bw = Math.max(topW, subW) + pad * 2
  const bx = POSTER_W - 64 - bw
  rr(ctx, bx, 74, bw, 96, 20)
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 2
  ctx.stroke()
  at(ctx, m.badge.top, bx + pad, 114, `600 34px ${SANS}`, '#ffffff')
  at(ctx, m.badge.sub, bx + pad, 150, `400 26px ${SANS}`, 'rgba(255,255,255,0.78)')

  panel(ctx, 254, '今天', m.dateLabel, m.rows, 'today')
  panel(ctx, 714, '本周', m.weekLabel, m.rows, 'week')

  at(ctx, m.site, POSTER_W / 2, 1246, `400 34px ${MONO}`, C.accent, 'center')
  at(ctx, '在浏览器打开这个网址就能练，进度只存在自己设备上', POSTER_W / 2, 1300, `400 27px ${SANS}`, C.ink2, 'center')
  ctx.restore()
}
