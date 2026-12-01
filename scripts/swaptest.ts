/**
 * 首页左右滑 + 切屏动画的无浏览器自检：
 * 把真的 usePageSwap 与真的 trackTransform 挂在假 hook 运行时上，喂一串指针事件，
 * 看页号与轨道位移怎么走；再静态核一眼样式里那些动画与栅格确实存在。
 * 跑法：npm run swaptest（已挂在 npm run smoke 末尾一起跑）
 */
import { readFileSync } from 'node:fs'
import { HOME_PAGES, pageIds } from '../src/lib/homes'
import { trackTransform, usePageSwap } from '../src/lib/pageswap'
import { resetSlots } from './fake-react'

const fails: string[] = []
const ok = (cond: unknown, msg: string) => {
  if (!cond) fails.push(msg)
  return Boolean(cond)
}

let tab = 0
let drag = 0
let handlers: ReturnType<typeof usePageSwap> = null as unknown as ReturnType<typeof usePageSwap>

/** 模拟一次渲染：假运行时把槽位归零，真 hook 拿到同一批 ref */
function render() {
  resetSlots()
  handlers = usePageSwap(HOME_PAGES.length, tab, (n) => { tab = n }, (d) => { drag = d })
}
render()

const touch = (x: number, y: number) => ({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y }) as never
const mouse = (x: number, y: number) => ({ pointerId: 2, pointerType: 'mouse', clientX: x, clientY: y }) as never
const T = () => trackTransform(tab, drag)
const begin = (p: { clientX: number; clientY: number }) => handlers.onPointerDown(p)
const move = (p: { clientX: number; clientY: number }) => handlers.onPointerMove(p)
const end = (p: { clientX: number; clientY: number }) => {
  handlers.onPointerUp(p)
  render()
}

// 1) 起手停在第一页：轨道一格不差
ok(tab === 0 && T() === 'translate3d(calc(0% + 0px), 0, 0)', `起手位移不对：${T()}`)

// 2) 左滑跟手：手指没抬起时轨道就要被推着走
begin(touch(400, 300))
move(touch(280, 301))
ok(drag === -120 && T().includes('+ -120px'), `滑到一半轨道没跟手：drag=${drag} ${T()}`)
move(touch(200, 302))
end(touch(200, 302))
ok(tab === 1 && drag === 0, `松手该翻到第二页：tab=${tab} drag=${drag}`)
ok(T() === 'translate3d(calc(-100% + 0px), 0, 0)', `第二页该整页对齐：${T()}`)

// 3) 右滑回第一页
begin(touch(200, 300))
move(touch(430, 301))
end(touch(430, 301))
ok(tab === 0 && T() === 'translate3d(calc(0% + 0px), 0, 0)', `右滑要回第一页：tab=${tab} ${T()}`)

// 4) 越界不许滑出页外：在第一页继续右滑，轨道只给三成跟手，抬手回到原位
begin(touch(120, 300))
move(touch(400, 302))
ok(drag > 0 && drag < 280, `到头那页要回弹式跟手，不该整段拉出去：drag=${drag}`)
end(touch(400, 302))
ok(tab === 0, `第一页右滑到底了还往哪翻：tab=${tab}`)

// 5) 短滑回弹：40px 不够阈值
begin(touch(400, 300))
move(touch(360, 301))
end(touch(360, 301))
ok(tab === 0 && drag === 0, `40px 的短滑不该翻页：tab=${tab} drag=${drag}`)

// 6) 竖着滚页面不许被当成翻页：横向没能压倒纵向
begin(touch(400, 300))
for (const dy of [80, 220, 460, 700]) move(touch(382, 300 + dy))
end(touch(382, 1000))
ok(tab === 0 && drag === 0, `竖着滚页面被判成翻页了：tab=${tab} drag=${drag}`)

// 7) 鼠标：中途不让轨道跟手（不然拖一下会选中文字），抬起那一下照样翻页
begin(mouse(400, 300))
move(mouse(150, 300))
ok(drag === 0, `鼠标拖动不该带着轨道走：drag=${drag}`)
end(mouse(150, 300))
ok(tab === 1, `鼠标横拖一下要能翻页：tab=${tab}`)
begin(mouse(150, 300))
end(mouse(420, 302))
ok(tab === 0, '鼠标反向也要能翻回来')

// 8) 中途换手指：第二根手指的移动不许干扰这一笔
tab = 0
render()
begin(touch(400, 300))
move({ pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 300 } as never)
ok(drag === 0, '别的指针的位移被算进了这一笔滑动')
move(touch(150, 302))
end(touch(150, 302))
ok(tab === 1, `换指针后原手势丢了：tab=${tab}`)

// 9) 取消（来电、系统手势打断）：位移归零、页号不动
begin(touch(400, 300))
move(touch(300, 301))
handlers.onPointerCancel(touch(300, 301))
render()
ok(drag === 0 && tab === 1, `手势被取消要回弹到原位：tab=${tab} drag=${drag}`)

// ---- 静态核查：两页的分配、样式里那些动画确实存在 ----
const css = readFileSync('src/styles.css', 'utf8')
const app = readFileSync('src/App.tsx', 'utf8')
const flat = HOME_PAGES.flat()

ok(HOME_PAGES.length === 2, `首页固定两页：${HOME_PAGES.length}`)
ok(new Set(flat).size === flat.length, `同一屏不许出现在两页里：${flat.join(',')}`)
ok(HOME_PAGES.every((p) => p.length <= 5), `一页别超过五张卡，手机上要一屏看完：${HOME_PAGES.map((p) => p.length).join('/')}`)
ok(
  JSON.stringify(pageIds(1)) === JSON.stringify(['wordbook', 'composition', 'settings']),
  `第二页要放单词本 / 作文 / 设置，且按这个次序：${pageIds(1).join(',')}`
)
ok(
  JSON.stringify(pageIds(0)) === JSON.stringify(['sprint', 'report', 'deposit', 'formula', 'cdrill']),
  `第一页次序：${pageIds(0).join(',')}`
)

ok(/\.home-track\s*\{[^}]*transition: *transform 300ms/.test(css), '.home-track 缺 transform 过渡，松手就是硬跳')
ok(/\.home-track\s*\{[^}]*touch-action: *pan-y/.test(css), '.home-track 没写 touch-action: pan-y，横滑会被浏览器当成返回手势')
ok(/\.home-page\s*\{[^}]*flex: *0 0 100%/.test(css), '.home-page 没锁成一页宽，两页会被挤扁')
ok(/\.home-viewport\s*\{[^}]*overflow: *clip/.test(css), '.home-viewport 没裁剪，第二页会把页面撑长而不是换页')
ok(/\.home-viewport\s*\{[^}]*touch-action: *pan-y/.test(css), '.home-viewport 没写 touch-action，横滑会被当成浏览器返回手势')
ok(/className="home-viewport" \{\.\.\.swap\}/.test(app), '滑动把手没挂在裁剪视口上，落在页外的半屏收不到手势')
ok(!/className="home-track"[^>]*\{\.\.\.swap\}/.test(app), '把手还挂在轨道上')
ok(!/-page \* \(100 \/ count\)/.test(readFileSync('src/lib/pageswap.ts', 'utf8')), '位移又按页数平分了：轨道本身就是一屏宽，一格要整屏')
ok(/\.page-in\s*\{\s*animation: *pageIn/.test(css), '切模块缺淡入，进屏还是硬切')
ok(app.includes('className="page-in"') && app.includes('key={screen}'), '模块屏没挂动画容器，或没按屏号重建')
ok(!css.includes('.mod-card:first-child'), '手机上放大哪张卡改成按 data-wide 认了，别再用 first-child')
ok(app.includes('‹ 首页') && app.includes('backConsumed()'), '顶栏返回首页或安卓返回键被改掉了')
ok(app.includes('aria-hidden='), '页外的卡片没标 aria-hidden，读屏会念到看不见的那页')

console.log(fails.length ? `SWIPE FAIL ${fails.length}\n${fails.map((f) => ` - ${f}`).join('\n')}` : `SWIPE PASS 两页 ${flat.length} 屏（${flat.join(' ')}）· 滑动 9 组用例 · 轨道/淡入样式核对`)
process.exitCode = fails.length ? 1 : 0
