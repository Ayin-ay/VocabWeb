/**
 * 首页三页滑动的无浏览器自检：
 * 把真的 usePageSwap 挂在假 hook 运行时 + 假轨道元素上，喂一串指针事件，
 * 断言它写进 style 的那串 transform（界面上真正生效的值）与页号怎么走，再静态核排版。
 * 跑法：npm run swaptest（已挂在 npm run smoke 末尾一起跑）
 */
import { readFileSync } from 'node:fs'
import { HOME_PAGES, pageIds, pageRows } from '../src/lib/homes'
import { AXIS_LOCK, EASE, RUBBER, SETTLE_MAX, SETTLE_MIN, SWIPE_MIN, settleMs, trackTransform, usePageSwap } from '../src/lib/pageswap'
import { resetSlots } from './fake-react'

const fails: string[] = []
const ok = (cond: unknown, msg: string) => {
  if (!cond) fails.push(msg)
  return Boolean(cond)
}

/** 读 offsetHeight 的那几次就是「逼样式重算」的现场，把当时写着的值抄下来，用来验顺序 */
const snaps: { transition: string; transform: string }[] = []

/** 假轨道：hook 只往 style 上写 transform / transition，这两个就是界面真值；parentElement 是那个裁剪框，宽度＝一屏 */
const el = {
  style: { transform: trackTransform(0), transition: '' } as Record<string, string>,
  parentElement: { clientWidth: 400 },
  get offsetHeight() {
    snaps.push({ transition: el.style.transition, transform: el.style.transform })
    return 853
  }
}
const ref = { current: el } as never

let tab = 0
let handlers: ReturnType<typeof usePageSwap> = null as unknown as ReturnType<typeof usePageSwap>

/** 模拟一次渲染：假运行时把槽位归零，真 hook 拿到同一个 ref，再把 React 该写的那串补上 */
function render() {
  resetSlots()
  handlers = usePageSwap(ref, HOME_PAGES.length, tab, (n) => {
    tab = n
  })
  el.style.transform = trackTransform(tab)
}
render()

const touch = (x: number, y: number, t = 0) =>
  ({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, timeStamp: t }) as never
const mouse = (x: number, y: number) => ({ pointerId: 2, pointerType: 'mouse', clientX: x, clientY: y }) as never
const begin = (p: { clientX: number; clientY: number }) => handlers.onPointerDown(p)
const move = (p: { clientX: number; clientY: number }) => handlers.onPointerMove(p)
const end = (p: { clientX: number; clientY: number }) => {
  handlers.onPointerUp(p)
  render()
}
const at = (x: number, y = 300) => ({ x, y })

// 1) 起手停在第一页：轨道一格不差
ok(tab === 0 && el.style.transform === 'translate3d(calc(0% + 0px), 0, 0)', `起手位移不对：${el.style.transform}`)

// 2) 按住就走：手指只走出 10px，轨道就该已经跟上，而不是等攒够 56px 才开始动
begin(touch(400, 300))
move(touch(400 - AXIS_LOCK - 2, 301))
ok(
  el.style.transform.includes(`+ -${AXIS_LOCK + 2}px`) && el.style.transition === 'none',
  `走出 ${AXIS_LOCK + 2}px 还没跟手：${el.style.transform} / transition=${el.style.transition}`
)
// 中途来回也不许重新判一次方向
move(touch(400 - 120, 302))
ok(el.style.transform.includes('+ -120px'), `跟手没继续：${el.style.transform}`)
end(touch(400 - 120, 302))
ok(tab === 1 && el.style.transform === 'translate3d(calc(-100% + 0px), 0, 0)', `松手该整页对齐到第二页：tab=${tab} ${el.style.transform}`)
ok(el.style.transition === '', '翻页后没把过渡交还给 CSS，松手就是硬跳')

// 3) 竖着先动：这一笔就此作废，不许抢纵向
el.style.transform = trackTransform(tab)
begin(touch(400, 300))
move(touch(404, 340))
move(touch(406, 620))
ok(el.style.transform === trackTransform(tab), `竖着滚被判成翻页：${el.style.transform}`)
end(touch(406, 620))
ok(tab === 1, `竖着滚之后抬手还是翻了页：tab=${tab}`)

// 4) 短滑回弹：跟了手但没到 56px，抬手回到当前这一页
begin(touch(400, 300))
move(touch(400 - SWIPE_MIN + 16, 301))
ok(el.style.transform.includes(`+ -${SWIPE_MIN - 16}px`), `短滑那一段也该跟手：${el.style.transform}`)
end(touch(400 - SWIPE_MIN + 16, 301))
ok(tab === 1 && el.style.transform === 'translate3d(calc(-100% + 0px), 0, 0)', `不够 ${SWIPE_MIN}px 不该翻页：tab=${tab} ${el.style.transform}`)

// 5) 走到最后一页继续左滑：只给三成跟手，抬手回弹
begin(touch(400, 300))
move(touch(200, 301))
end(touch(200, 301))
ok(tab === 2, `该翻到第三页：tab=${tab}`)
begin(touch(400, 300))
move(touch(200, 302))
ok(el.style.transform.includes(`+ -${Math.round(200 * RUBBER)}px`), `到头那页要回弹式跟手：${el.style.transform}`)
end(touch(200, 302))
ok(tab === 2 && el.style.transform === 'translate3d(calc(-200% + 0px), 0, 0)', `最后一页不许翻出去：tab=${tab} ${el.style.transform}`)

// 6) 右滑一路回第一页
for (let i = 0; i < 2; i += 1) {
  begin(touch(200, 300))
  move(touch(430, 301))
  end(touch(430, 301))
}
ok(tab === 0 && el.style.transform === 'translate3d(calc(0% + 0px), 0, 0)', `右滑要回到第一页：tab=${tab} ${el.style.transform}`)

// 7) 第一页右滑到底：同样只给三成跟手再回弹
begin(touch(120, 300))
move(touch(400, 302))
ok(el.style.transform.includes(`+ ${Math.round(280 * RUBBER)}px`), `第一页右滑要回弹式跟手：${el.style.transform}`)
end(touch(400, 302))
ok(tab === 0, `第一页右滑到底了还往哪翻：tab=${tab}`)

// 8) 鼠标：中途不跟手（不然拖一下会选中卡片文字），抬起那一下照样翻页
begin(mouse(400, 300))
move(mouse(150, 300))
ok(el.style.transform === 'translate3d(calc(0% + 0px), 0, 0)', `鼠标拖动不该带着轨道走：${el.style.transform}`)
end(mouse(150, 300))
ok(tab === 1, `鼠标横拖一下要能翻页：tab=${tab}`)
begin(mouse(150, 300))
end(mouse(420, 302))
ok(tab === 0, `鼠标反向要能翻回来：tab=${tab}`)

// 9) 中途换手指：第二根手指的移动不许干扰这一笔
tab = 0
render()
begin(touch(400, 300))
move({ pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 300 } as never)
ok(el.style.transform === 'translate3d(calc(0% + 0px), 0, 0)', '别的指针的位移被算进了这一笔滑动')
move(touch(150, 302))
end(touch(150, 302))
ok(tab === 1, `换指针后原手势丢了：tab=${tab}`)

// 10) 取消（来电、系统手势打断）：轨道回到当前页，页号不动
begin(touch(400, 300))
move(touch(300, 301))
handlers.onPointerCancel(touch(300, 301))
render()
ok(tab === 1 && el.style.transform === 'translate3d(calc(-100% + 0px), 0, 0)', `手势被取消要回弹到原位：tab=${tab} ${el.style.transform}`)

// 11) 松手补间的时长跟着手指速度和剩下的路走，不再一路都按 CSS 那段固定 300ms
ok(settleMs(0, 2) === 0 && settleMs(200, 0) === 0, '拿不到布局宽度或速度时要交回 CSS 那段（返回 0）')
ok(settleMs(1000, 4) === SETTLE_MAX && settleMs(20, 4) === SETTLE_MIN, `补间时长要夹在 ${SETTLE_MIN}–${SETTLE_MAX}ms`)
tab = 0
render()
begin(touch(400, 300, 0))
move(touch(300, 301, 100))
move(touch(200, 302, 200))
const before = snaps.length
end(touch(200, 302, 200))
// 一屏 400px，手指 1px/ms 走了 200px，剩下 200px → 260ms
ok(
  el.style.transition === `transform 260ms ${EASE}`,
  `松手没按速度算补间时长：transition=${el.style.transition}`
)
ok(tab === 1, `带时间戳的这一笔没翻页：tab=${tab}`)
// 12) 交还过渡之后、写新位移之前必须逼一次样式重算，否则浏览器按「从没开过过渡」直接跳
const snap = snaps[snaps.length - 1]
ok(snaps.length > before, `松手没读一次布局（没逼样式重算），过渡开不起来：${snaps.length}`)
ok(
  Boolean(snap) && snap.transition !== 'none' && snap.transform.includes('+ -200px'),
  `重算发生的那一瞬间不对：${JSON.stringify(snap)}`
)

// 13) 短滑回弹也按速度补，且页号不动
tab = 0
render()
begin(touch(400, 300, 0))
move(touch(370, 301, 30))
move(touch(352, 302, 60))
end(touch(352, 302, 60))
ok(
  tab === 0 && el.style.transform === 'translate3d(calc(0% + 0px), 0, 0)',
  `不够 ${SWIPE_MIN}px 该回弹到本页：tab=${tab} ${el.style.transform}`
)
ok(el.style.transition === `transform ${SETTLE_MIN}ms ${EASE}`, `回弹那一下没交还过渡：${el.style.transition}`)

// ---- 静态核查：三页的分配、排版与样式里那些动画确实存在 ----
const css = readFileSync('src/styles.css', 'utf8')
const app = readFileSync('src/App.tsx', 'utf8')
const swap = readFileSync('src/lib/pageswap.ts', 'utf8')
const cards = readFileSync('src/views/HomeCards.tsx', 'utf8')
const flat = HOME_PAGES.flatMap((p) => p.cells.map((c) => c.id))

ok(HOME_PAGES.length === 3, `首页固定三页：${HOME_PAGES.length}`)
ok(new Set(flat).size === flat.length, `同一屏不许出现在两页里：${flat.join(',')}`)
ok(
  JSON.stringify(pageIds(0)) === JSON.stringify(['report']),
  `第一页只放战绩：${pageIds(0).join(',')}`
)
ok(
  JSON.stringify(pageIds(1)) === JSON.stringify(['sprint', 'deposit', 'formula', 'cdrill']),
  `第二页要放冲刺 / 沉淀 / 公式 / 速刷，且按这个次序：${pageIds(1).join(',')}`
)
ok(
  JSON.stringify(pageIds(2)) === JSON.stringify(['wordbook', 'composition', 'settings']),
  `第三页要放单词本 / 作文 / 设置：${pageIds(2).join(',')}`
)
ok(
  HOME_PAGES.every((p) => (p.cols * pageRows(p)) === p.cells.reduce((n, c) => n + c.w * c.h, 0)),
  `某一页没铺满：${HOME_PAGES.map((p) => `${p.cols}列×${pageRows(p)}行`).join(' ')}`
)

ok(/\.home-swipe\s*\{[^}]*touch-action: *none/.test(css), '.home-swipe 没写 touch-action: none，浏览器会把横滑抢去当滚动或返回手势')
ok(/\.home-swipe\s*\{[^}]*flex: *1/.test(css), '.home-swipe 没撑满剩余高度，手势区就只覆盖半屏')
ok(/className="home-swipe" \{\.\.\.swap\}/.test(app), '滑动把手没挂在铺满整屏的手势层上')
ok(/\.home-viewport\s*\{[^}]*overflow: *clip/.test(css), '.home-viewport 没裁剪，其余两页会把页面撑长而不是换页')
ok(/main\[data-tab='home'\]\s*\{[^}]*overflow: *hidden/.test(css), '首页那一屏没锁死纵向，卡片一高就能上下滚')
ok(/\.mods\s*\{[^}]*grid-template-rows: *repeat\(var\(--rows/.test(css), '.mods 没按格位铺行高，卡片撑不满这一屏')
ok(/\.mods\s*\{[^}]*flex: *1/.test(css), '.mods 没吃满这一屏的高度，卡片只会盖住内容那么高')
ok(/\.mod-card\s*\{[^}]*overflow: *hidden/.test(css), '.mod-card 没裁剪，内容一多就把整页顶出滚动条')
ok(/\.home-page\s*\{[^}]*display: *flex/.test(css), '.home-page 没做成 flex 列，撑不满一屏')
/* 祖先 #root 只有 min-height，百分比高度在这条链上会退化成内容高（他手机上「只覆盖上半屏」就是这么来的） */
const homeChain = css.slice(css.indexOf('.home-swipe'), css.indexOf('.page-dots'))
ok(!/height: *100%/.test(homeChain), '首页高度链里又出现了 height: 100%：这条链必须全靠 flex 撑')
ok(/\.home-track\s*\{[^}]*flex: *0 0 100%/.test(css), '.home-track 没钉成一屏宽，translate3d 的 100% 就不是整屏')
ok(css.includes(EASE), '.home-track 那段补间曲线和 pageswap 里的 EASE 不是同一条，松手会用错曲线')
ok(/\.home-track\s*\{[^}]*transition: *transform \d+ms/.test(css), '.home-track 没写补间，pageswap 交还给 CSS 的那一下是瞬移')
ok(
  /button\.mod-card:active:not\(:disabled\)/.test(css),
  '首页卡的按压态没单独按住：通用 button:active 会整块换底色，和松手那一下的补间撞在同一帧，每翻一页重画一张渐变卡'
)
ok(/\.mini-board\s*\{[^}]*pointer-events: *none/.test(css), 'mini 盘没设 pointer-events: none，点它会挡住进屏')
ok(!swap.includes('(100 / count)'), '位移又按页数平分了：轨道本身就是一屏宽，一格要整屏')
ok(!cards.includes('word.cn'), '首页冲刺卡露了中文，进屏前就等于看见答案')
ok(/\.page-in\s*\{\s*animation: *pageIn/.test(css), '切模块缺淡入，进屏还是硬切')
ok(app.includes('className="page-in"') && app.includes('key={screen}'), '模块屏没挂动画容器，或没按屏号重建')
ok(!css.includes('.mod-card:first-child'), '放大哪张卡现在由格位写死，别再用 first-child')
ok(app.includes('‹ 首页') && app.includes('backConsumed()'), '顶栏返回首页或安卓返回键被改掉了')
ok(app.includes('aria-hidden='), '页外的卡片没标 aria-hidden，读屏会念到看不见的那页')

console.log(
  fails.length
    ? `SWIPE FAIL ${fails.length}\n${fails.map((f) => ` - ${f}`).join('\n')}`
    : `SWIPE PASS 三页 ${flat.length} 屏（${flat.join(' ')}）· 跟手/回弹/补间 13 组用例 · 排版与裁剪核对`
)
process.exitCode = fails.length ? 1 : 0
