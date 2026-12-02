/** 场地照他给的图：上方 5 行草地（僵尸压下来）+ 下方 2 行泥土（花圃，当屏障用） */
export const COLS = 5
export const GRASS = 5
export const SOIL = 2
export const ROWS = GRASS + SOIL
/** 泥土那两行是屏障：僵尸走到草地最后一行就撞屏障，不再啃屏障里的花 */
export const BARRIER = ROWS - SOIL
/** 草地最后一行＝屏障线，站在这行的僵尸每回合扣玩家 1 点生命 */
export const LINE = BARRIER - 1
/** 生命值上限，与「连续答对几题回 1 点」 */
export const HP_MAX = 3
export const HEAL_EVERY = 2
/** 花盆里那颗种子的点数 */
export const POT_START = 1
/** 第 13 回合起每这么多回合从草地顶部落一只新僵尸，前 12 回合还是 3 回合一只 */
export const SPAWN_EVERY = 1
export const SPAWN_EVERY_EARLY = 3
/** 种子点数与僵尸血量的档位从这里放开：前 12 回合只有 1 点种子和 2 血僵尸，之后每 TIER_STEP 回合再抬一档 */
export const SEED_TWO_FROM = 13
export const TIER_STEP = 8
/** 3 点种子第一次落下来的回合 */
export const SEED_THREE_FROM = SEED_TWO_FROM + TIER_STEP

export interface Plant {
  r: number
  c: number
  /** 打僵尸的伤害，同名合并后翻倍 */
  v: number
}

export interface Zombie {
  id: number
  r: number
  c: number
  /** 血量，各只不同 */
  hp: number
  /** 啃一口的伤害 */
  atk: number
  /** 每几回合才动一次，1＝每回合都动；重型僵尸是 2 或 3 */
  every: number
}

export interface Cell {
  r: number
  c: number
}

export interface Seed {
  r: number
  c: number
  /** 收进花盆后就是那株的点数 */
  v: number
}

export type Sel = Cell | 'pot' | null

export interface GardenState {
  plants: Plant[]
  zombies: Zombie[]
  seeds: Seed[]
  /** 花盆里存的那颗种子点数，只能存一颗，空盆是 null */
  pot: number | null
  /** 答对攒下来的行动次数 */
  energy: number
  /** 玩家生命值，归零就输 */
  hp: number
  /** 连续答对题数，攒满 HEAL_EVERY 回 1 点生命 */
  heal: number
  turn: number
  status: 'ready' | 'lost'
  sel: Sel
  log: string[]
  nextId: number
}

const cellKey = (r: number, c: number) => `${r},${c}`
const rnd = (n: number) => Math.floor(Math.random() * n)
const pickOne = <T,>(arr: T[]): T | undefined => (arr.length ? arr[rnd(arr.length)] : undefined)

export function plantAt(g: GardenState, r: number, c: number): Plant | undefined {
  return g.plants.find((p) => p.r === r && p.c === c)
}

export function zombieAt(g: GardenState, r: number, c: number): Zombie | undefined {
  return g.zombies.find((z) => z.r === r && z.c === c)
}

export function seedAt(g: GardenState, r: number, c: number): Seed | undefined {
  return g.seeds.find((s) => s.r === r && s.c === c)
}

export function occupied(g: GardenState, r: number, c: number): boolean {
  return Boolean(plantAt(g, r, c) || zombieAt(g, r, c) || seedAt(g, r, c))
}

export function emptyCells(g: GardenState, from: number, to: number): Cell[] {
  const out: Cell[] = []
  for (let r = from; r < to; r += 1) for (let c = 0; c < COLS; c += 1) if (!occupied(g, r, c)) out.push({ r, c })
  return out
}

function withLog(g: GardenState, lines: string[]): GardenState {
  if (!lines.length) return g
  return { ...g, log: [...lines, ...g.log].slice(0, 5) }
}

/** 开局最简：场上一只 1 血僵尸、一株花都没有，花要玩家自己从花盆种下去 */
export function newGarden(): GardenState {
  const spots: Cell[] = []
  for (let r = 0; r < 2; r += 1) for (let c = 0; c < COLS; c += 1) if (!(r === 0 && c === 2)) spots.push({ r, c })
  const spot = pickOne(spots) ?? { r: 0, c: 0 }
  return {
    plants: [],
    zombies: [{ id: 1, r: spot.r, c: spot.c, hp: 1, atk: 1, every: 1 }],
    seeds: [],
    pot: POT_START,
    energy: 0,
    hp: HP_MAX,
    heal: 0,
    turn: 1,
    status: 'ready',
    sel: null,
    log: ['先答对一题，点花盆再点一格把种子种下去'],
    nextId: 2
  }
}

/**
 * 答一题就是一个回合：不管对错，花先开火（答对才开火）、僵尸跟着行动、顶上刷新。
 * 答对另外攒一次行动、并推进回血进度，行动次数留着点棋盘用。
 */
export function answer(g: GardenState, ok: boolean): GardenState {
  if (g.status !== 'ready') return g
  if (!ok) return runZombieTurn({ ...g, heal: 0 })
  const heal = g.heal + 1
  const back = heal % HEAL_EVERY === 0 && g.hp < HP_MAX
  const next: GardenState = { ...g, energy: g.energy + 1, heal, hp: back ? g.hp + 1 : g.hp }
  return runMyTurn(back ? withLog(next, [`连续答对 ${heal} 题，回复 1 点生命`]) : next)
}

/**
 * 点两格就是一个行动：空格＝移动、同点数＝合并（翻倍）、不同点数＝交换、
 * 先点花盆再点泥土里的空格＝把盆里的种下去。花盆不许跟场上的花换数值，也不收场上的花，那样点＝无效操作。
 * 只花行动次数，不推进回合。
 */
export function tap(g: GardenState, r: number, c: number): GardenState {
  if (g.status !== 'ready') return g
  if (!g.sel) {
    if (r < 0) return g.pot === null ? g : { ...g, sel: 'pot' }
    return plantAt(g, r, c) ? { ...g, sel: { r, c } } : g
  }
  if (g.sel === 'pot') {
    if (g.pot === null) return { ...g, sel: null }
    /** 只认空格：那一格里已经有花、僵尸或种子都算点错，不换也不重叠 */
    if (occupied(g, r, c)) return { ...g, sel: null }
    if (g.energy <= 0) return withLog({ ...g, sel: null }, ['没有行动次数，先答对一题'])
    const next: GardenState = { ...g, plants: [...g.plants, { r, c, v: g.pot }], pot: null, sel: null, energy: g.energy - 1 }
    return withLog(next, [`花盆种到第 ${r + 1} 行，伤害 ${g.pot}`])
  }
  const from = plantAt(g, g.sel.r, g.sel.c)
  if (!from) return { ...g, sel: null }
  if (g.sel.r === r && g.sel.c === c) return { ...g, sel: null }
  /** 选中花再点花盆＝无效操作：花不收进盆，点数也不换 */
  if (r < 0) return { ...g, sel: null }
  if (zombieAt(g, r, c) || seedAt(g, r, c)) return { ...g, sel: null }
  if (g.energy <= 0) return withLog({ ...g, sel: null }, ['没有行动次数，先答对一题'])
  const to = plantAt(g, r, c)
  const fromCell = g.sel
  if (to) {
    if (to.v === from.v) {
      const plants = g.plants.filter((p) => p !== from).map((p) => (p === to ? { ...p, v: p.v * 2 } : p))
      return withLog({ ...g, plants, sel: null, energy: g.energy - 1 }, [`合成：${from.v} + ${to.v} ＝ ${from.v * 2}`])
    }
    const plants = g.plants.map((p) => {
      if (p === from) return { ...p, r: to.r, c: to.c }
      if (p === to) return { ...p, r: fromCell.r, c: fromCell.c }
      return p
    })
    return withLog({ ...g, plants, sel: null, energy: g.energy - 1 }, ['两株换了位'])
  }
  const plants = g.plants.map((p) => (p === from ? { ...p, r, c } : p))
  return withLog({ ...g, plants, sel: null, energy: g.energy - 1 }, [`${from.v} 挪到第 ${r + 1} 行第 ${c + 1} 列`])
}

/** 花盆格 */
export function tapPot(g: GardenState): GardenState {
  return tap(g, -1, -1)
}

/** 我方那一回合：花先开火，再轮到僵尸行动、种子往下飘，最后刷新 */
export function runMyTurn(g: GardenState): GardenState {
  return finish(seedPhase(zombiePhase(fire({ ...g, sel: null }))), true)
}

/** 答错那一回合：花不开火，只有僵尸行动 + 种子往下飘 + 刷新 */
export function runZombieTurn(g: GardenState): GardenState {
  if (g.status !== 'ready') return g
  return finish(seedPhase(zombiePhase({ ...g, sel: null })), true)
}

/** 每株花打同列上方最近的一只僵尸，伤害＝点数；先碰到种子就一发换一颗 */
function fire(g: GardenState): GardenState {
  const zombies = g.zombies.map((z) => ({ ...z }))
  const seeds = g.seeds.map((s) => ({ ...s }))
  let pot = g.pot
  const lines: string[] = []
  for (const p of [...g.plants].sort((a, b) => b.r - a.r)) {
    const target = zombies.filter((z) => z.c === p.c && z.r < p.r).sort((a, b) => b.r - a.r)[0]
    const blocker = seeds.filter((s) => s.c === p.c && s.r < p.r).sort((a, b) => b.r - a.r)[0]
    if (blocker && (!target || blocker.r > target.r)) {
      seeds.splice(seeds.indexOf(blocker), 1)
      const kept = pot === null || blocker.v > pot
      if (kept) pot = blocker.v
      lines.push(`第 ${p.c + 1} 列打掉种子 ${blocker.v}，花盆${kept ? `收进 ${blocker.v}` : `还是留 ${pot}`}`)
      continue
    }
    if (!target) continue
    target.hp -= p.v
    lines.push(`${p.v} 打到第 ${target.c + 1} 列（剩 ${Math.max(0, target.hp)}）`)
    if (target.hp <= 0) zombies.splice(zombies.indexOf(target), 1)
  }
  return withLog({ ...g, zombies, seeds, pot }, lines)
}

/**
 * 站在屏障线（草地最后一行）的僵尸撞屏障：不啃泥土那两行里的花，改成扣玩家 1 点生命。
 * 线上方正下方有花就停下啃（啃也算这一步行动），没花才往前压一格。
 */
function zombiePhase(g: GardenState): GardenState {
  const plants = g.plants.map((p) => ({ ...p }))
  const zombies = g.zombies.map((z) => ({ ...z }))
  const lines: string[] = []
  let hp = g.hp
  for (const z of [...zombies].sort((a, b) => b.r - a.r)) {
    if (z.every > 1 && g.turn % z.every !== 0) continue
    if (z.r >= LINE) {
      hp = Math.max(0, hp - 1)
      lines.push(`第 ${z.c + 1} 列撞上屏障，掉 1 点生命（剩 ${hp}）`)
      continue
    }
    const below = plants.find((p) => p.r === z.r + 1 && p.c === z.c)
    if (below) {
      below.v -= z.atk
      if (below.v <= 0) {
        plants.splice(plants.indexOf(below), 1)
        lines.push(`第 ${z.c + 1} 列那株被啃没了`)
      } else {
        lines.push(`第 ${z.c + 1} 列停下啃一口（那株剩 ${below.v}）`)
      }
      continue
    }
    if (zombies.some((o) => o !== z && o.r === z.r + 1 && o.c === z.c)) continue
    if (g.seeds.some((s) => s.r === z.r + 1 && s.c === z.c)) continue
    z.r += 1
  }
  return withLog({ ...g, plants, zombies, hp, status: hp <= 0 ? 'lost' : g.status }, lines)
}

/** 种子跟僵尸一样从顶上落，每回合往下飘一格；压到屏障线就停住等花开火，撞进僵尸那格就被踩掉 */
function seedPhase(g: GardenState): GardenState {
  const seeds = g.seeds.map((s) => ({ ...s }))
  const lines: string[] = []
  for (const s of [...seeds].sort((a, b) => b.r - a.r)) {
    if (s.r >= LINE) continue
    const step = s.r + 1
    /** 僵尸这回合没挪窝才会挡在这儿：种子落下去被踩掉，不许停在它头顶 */
    if (zombieAt(g, step, s.c)) {
      seeds.splice(seeds.indexOf(s), 1)
      lines.push(`第 ${s.c + 1} 列那颗种子落到僵尸身上，被踩掉了`)
      continue
    }
    if (plantAt(g, step, s.c) || seeds.some((o) => o !== s && o.r === step && o.c === s.c)) continue
    s.r = step
  }
  return withLog({ ...g, seeds }, lines)
}

/** 越往后档位越高且不封顶：第 13 回合起每 TIER_STEP 回合抬一档，种子点数和僵尸血量两端一起往上走 */
function tier(turn: number): number {
  return turn < SEED_TWO_FROM ? 1 : 2 + Math.floor((turn - SEED_TWO_FROM) / TIER_STEP)
}

/** 落两颗取大的那颗：不然高档位也净刷 1 点，3 点以上的种子出不来 */
export function seedValue(turn: number): number {
  const t = tier(turn)
  return Math.max(1 + rnd(t), 1 + rnd(t))
}

/** 场上最高那株花的点数——僵尸拿它定血量，不然花叠起来之后回合毫无威胁 */
function strongest(g: GardenState): number {
  return g.plants.reduce((m, p) => Math.max(m, p.v), POT_START)
}

const evenUp = (n: number) => Math.max(2, Math.ceil(n / 2) * 2)

/** 普通僵尸：一回合动一次，血量至少是你最强那株的 1.5 倍，啃一口顶它的一半 */
function normalStats(t: number, strong: number): Pick<Zombie, 'hp' | 'atk' | 'every'> {
  const anchor = t >= 2 ? strong : POT_START
  return {
    hp: evenUp(Math.max(2 + rnd(t) * 2, anchor * 1.5)),
    atk: Math.max(t === 1 ? 1 : 1 + rnd(2), Math.ceil(anchor / 2)),
    every: 1
  }
}

/** 重型僵尸：血量至少是最强那株的 3 倍、一口啃掉一整株，但每 2／3 回合才动一次 */
function heavyStats(t: number, strong: number): Pick<Zombie, 'hp' | 'atk' | 'every'> {
  const anchor = t >= 2 ? strong : POT_START
  return {
    hp: evenUp(Math.max(4 * t, anchor * 3)),
    atk: Math.max(t === 2 ? 2 : 4, anchor),
    every: t === 2 ? 2 : 3
  }
}

/** 回合数、新僵尸、新种子：回合没有上限，僵尸越堆越多，两者都从顶上第一排落 */
function finish(g: GardenState, spawn: boolean): GardenState {
  if (g.status !== 'ready') return { ...g, sel: null }
  let next: GardenState = { ...g, turn: g.turn + 1, sel: null }
  const gate = next.turn < SEED_TWO_FROM ? SPAWN_EVERY_EARLY : SPAWN_EVERY
  if (spawn && next.turn % gate === 0) {
    const spot = pickOne(emptyCells(next, 0, 1))
    if (spot) {
      const t = tier(next.turn)
      const strong = strongest(next)
      const heavy = t >= 2 && rnd(t >= 4 ? 3 : 5) === 0
      const z: Zombie = { id: next.nextId, r: spot.r, c: spot.c, ...(heavy ? heavyStats(t, strong) : normalStats(t, strong)) }
      next = withLog(
        { ...next, zombies: [...next.zombies, z], nextId: next.nextId + 1 },
        [heavy ? `顶上落下一只 ${z.hp} 血的重型僵尸，每 ${z.every} 回合才动一次` : `顶上落下一只 ${z.hp} 血的僵尸`]
      )
    }
  }
  if (spawn && rnd(2) === 0) {
    const spot = pickOne(emptyCells(next, 0, 1))
    if (spot) next = { ...next, seeds: [...next.seeds, { ...spot, v: seedValue(next.turn) }] }
  }
  return next
}

export function reset(): GardenState {
  return newGarden()
}

const isCell = (x: unknown): x is Cell => {
  const o = x as Cell
  return Boolean(o) && Number.isInteger(o.r) && Number.isInteger(o.c) && o.r >= 0 && o.r < ROWS && o.c >= 0 && o.c < COLS
}
const isPlant = (x: unknown): x is Plant => {
  const o = x as Plant
  return isCell(o) && Number.isFinite(o.v) && o.v > 0
}
const isZombie = (x: unknown): x is Zombie => {
  const o = x as Zombie
  return isCell(o) && o.r < BARRIER && Number.isFinite(o.hp) && o.hp > 0 && Number.isFinite(o.atk) && o.atk > 0 && Number.isInteger(o.id)
}
const isSeed = (x: unknown): x is Seed => {
  const o = x as Seed
  return isCell(o) && Number.isFinite(o.v) && o.v > 0
}

/** 存档可能来自旧版本或被手改过，读进来先洗一遍 */
export function normalize(g: GardenState | null | undefined): GardenState | null {
  if (!g || !Array.isArray(g.plants) || !Array.isArray(g.zombies) || !Array.isArray(g.seeds)) return null
  const seen = new Set<string>()
  const dedupe = <T extends Cell>(arr: T[]): T[] => {
    const out: T[] = []
    for (const x of arr) {
      if (seen.has(cellKey(x.r, x.c))) continue
      seen.add(cellKey(x.r, x.c))
      out.push(x)
    }
    return out
  }
  const plants = dedupe(g.plants.filter(isPlant))
  const zombies = dedupe(g.zombies.filter(isZombie)).map((z) => ({
    ...z,
    every: Number.isInteger(z.every) && z.every >= 1 ? z.every : 1
  }))
  const seeds = dedupe(g.seeds.filter(isSeed))
  const status: GardenState['status'] = g.status === 'lost' ? 'lost' : 'ready'
  return {
    plants,
    zombies,
    seeds,
    pot: Number.isFinite(g.pot as number) ? (g.pot as number) : null,
    energy: Number.isFinite(g.energy) && g.energy >= 0 ? Math.floor(g.energy) : 0,
    hp: status === 'lost' ? 0 : Number.isFinite(g.hp) && g.hp > 0 ? Math.min(HP_MAX, Math.floor(g.hp)) : HP_MAX,
    heal: Number.isInteger(g.heal) && g.heal >= 0 ? Math.floor(g.heal) : 0,
    turn: Number.isInteger(g.turn) && g.turn > 0 ? g.turn : 1,
    status,
    sel: g.sel === 'pot' || isCell(g.sel) ? g.sel : null,
    log: Array.isArray(g.log) ? g.log.filter((l): l is string => typeof l === 'string').slice(0, 5) : [],
    nextId: Number.isInteger(g.nextId) ? g.nextId : zombies.length + 1
  }
}

export function ensure(g: GardenState | null | undefined): GardenState {
  return normalize(g) ?? newGarden()
}
