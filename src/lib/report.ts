/**
 * 战绩板块：把「今天」和「这一周」那两格按天计数摆成一张可分享的竖版海报。
 * 只读 days 那一份档，自己不写任何存储；将来后端通了，同一格就是排行榜的 days 行。
 * 海报由 canvas 绘制，页面上看到的那张画布就是导出的那张图，不做第二次排版。
 */
import { accuracy, checkIn, nowKey, targetsOf, todayRow, weekKeys, weekRow } from './days'
import type { CheckIn, Days, Targets } from './days'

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

/** 徽章只有一行的地方：哪项没到位就说哪项，全凭「还差 N 项」会把人引到错的那栏 */
function badgeTop(check: CheckIn): string {
  if (check.hit) return '今日已签到'
  if (check.legacy) return `还差 ${check.need} 词签到`
  const miss = check.parts.filter((p) => !p.hit)
  if (miss.length !== 1) return `还差 ${check.miss} 项签到`
  const only = miss[0]!
  return `还差 ${only.label} ${only.target - only.done} ${only.unit}`
}

export function posterModel(days: Days, nick: string, key: string = nowKey(), targets: Targets = targetsOf(null)): PosterModel {
  const t = todayRow(days, key)
  const w = weekRow(days, key)
  const check = checkIn(days, targets, key)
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
      top: badgeTop(check),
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

/** 今天与本周两张卡一样高，中间夹一条今日打卡，三块加起来正好落在页脚之上 */
const PANEL_H = 390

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

/** 一张卡：标题 + 两个大数 + 四个小数。行高按卡高按比例分，卡一矮就不会把最后一行挤出去 */
function panel(ctx: CanvasRenderingContext2D, y: number, h: number, title: string, sub: string, rows: MetricRow[], pick: 'today' | 'week'): void {
  const x = 48
  const w = POSTER_W - x * 2
  box(ctx, x, y, w, h)
  at(ctx, title, x + 44, y + 62, `600 44px ${SANS}`, C.ink)
  at(ctx, sub, x + w - 44, y + 62, `400 30px ${SANS}`, C.ink2, 'right')

  const inner = w - 88
  rows.slice(0, 2).forEach((r, i) => {
    stat(ctx, x + 44 + (inner / 2) * (i + 0.5), y + h * 0.47, r[pick], r.unit, r.label, true)
  })
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + 44, y + h * 0.635)
  ctx.lineTo(x + w - 44, y + h * 0.635)
  ctx.stroke()
  const small = Math.max(1, rows.length - 2)
  rows.slice(2).forEach((r, i) => {
    stat(ctx, x + 44 + (inner / small) * (i + 0.5), y + h * 0.805, r[pick], r.unit, r.label, false)
  })
}

/**
 * 今日打卡那一横条：三项各占一栏，写「当日已到 / 设的每日量」，到位的染成主色；
 * 量设成 0 的那项写「不要求」，格位照占着——关一项就把整条重排会看着像跳字。
 * 只有今天这一栏有数，本周那栏不重复摆——目标按天设，累到一周反而看不出还差哪项。
 */
function checkinBar(ctx: CanvasRenderingContext2D, y: number, h: number, check: CheckIn): void {
  const x = 48
  const w = POSTER_W - x * 2
  box(ctx, x, y, w, h)
  const on = check.parts.filter((p) => !p.off).length
  at(ctx, '今日打卡', x + 44, y + 58, `600 40px ${SANS}`, C.ink)
  at(
    ctx,
    check.hit ? (on >= check.parts.length ? '三项已齐' : '今日已到位') : `还差 ${check.miss} 项`,
    x + w - 44,
    y + 58,
    `400 30px ${SANS}`,
    check.hit ? C.accent : C.ink2,
    'right'
  )
  const inner = w - 88
  const n = check.parts.length
  const gap = 6
  check.parts.forEach((p, i) => {
    const cx = x + 44 + (inner / n) * (i + 0.5)
    const txt = p.off ? String(num(p.done)) : `${num(p.done)}/${num(p.target)}`
    ctx.font = `600 46px ${MONO}`
    const vw = ctx.measureText(txt).width
    ctx.font = `500 24px ${SANS}`
    const uw = p.off ? 0 : ctx.measureText(p.unit).width
    const left = cx - (vw + (p.off ? 0 : gap + uw)) / 2
    const ink = p.off ? C.ink2 : p.hit ? C.accent : C.ink
    at(ctx, txt, left, y + 120, `600 46px ${MONO}`, ink)
    if (!p.off) at(ctx, p.unit, left + vw + gap, y + 120, `500 24px ${SANS}`, C.ink2)
    at(
      ctx,
      p.off ? `${p.label} 不要求` : p.hit ? `${p.label} 已到` : p.label,
      cx,
      y + 150,
      `400 25px ${SANS}`,
      p.off || !p.hit ? C.ink2 : C.accent,
      'center'
    )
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

  panel(ctx, 242, PANEL_H, '今天', m.dateLabel, m.rows, 'today')
  checkinBar(ctx, 654, 170, m.check)
  panel(ctx, 846, PANEL_H, '本周', m.weekLabel, m.rows, 'week')

  at(ctx, m.site, POSTER_W / 2, 1282, `400 34px ${MONO}`, C.accent, 'center')
  at(ctx, '在浏览器打开这个网址就能练，进度只存在自己设备上', POSTER_W / 2, 1322, `400 27px ${SANS}`, C.ink2, 'center')
  ctx.restore()
}
