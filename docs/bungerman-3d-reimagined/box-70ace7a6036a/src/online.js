// Online match for Bungerman 3D Reimagined. The host runs these rules; everyone
// else draws the host's snapshots. Fighter ids stay contiguous so the renderer can
// index them, and each client swaps its own fighter into id 0 (the local player).
import { Game } from './game.js'
import { rules as R, cast, spawns, X, Y, speed } from './rules.js'
const eps = 1e-8

export class OnlineGame extends Game {
  constructor({ players, seed = 1, map = 0 }) {
    const sorted = [...players].sort((a, b) => a.slot - b.slot)
    if (sorted.length < 2 || sorted.length > 4 || sorted.some(p => !cast[p.kind] || !p.uid)) throw new Error('Invalid match roster.')
    super(sorted[0].kind, map, seed, 1)
    this.scripted = true; this.online = true
    this.actors = sorted.map((p, id) => {
      const i = spawns[p.slot]
      return { id, kind: p.kind, alive: true, i, x: X(i), y: Y(i), px: X(i), py: Y(i), face: 2, move: 0, run: 0, walk: 0, prev: -1, turn: -1, guard: R.guard,
        boost: 0, ammo: 0, reload: 0, range: R.range, pose: null, hand: null, think: 0, plan: -1, slot: p.slot, uid: p.uid, kos: 0 }
    })
    this.p = this.actors[0]
    this.inputs = new Map(); this.history = []; this.seq = 0; this.steps = 0; this.winner = undefined
  }
  event(type, i, a, extra = {}) {
    const e = { type, i, id: a?.id ?? 0, ...extra, seq: ++this.seq }
    this.events.push(e); this.history.push(e)
    if (this.history.length > 200) this.history.splice(0, this.history.length - 200)
  }
  setInput(id, packet) {
    if (!this.actors[id] || !packet || typeof packet !== 'object') return
    const old = this.inputs.get(id) ?? { bombSeq: 0, fireSeq: 0, bomb: false, fire: false }
    const dir = [0, 1, 2, 3].includes(packet.dir) ? packet.dir : -1, prev = [0, 1, 2, 3].includes(packet.old) ? packet.old : -1
    const next = { ...old, dir, old: prev, at: this.t }
    for (const k of ['bomb', 'fire']) { const s = packet[k + 'Seq']; if (Number.isSafeInteger(s) && s > old[k + 'Seq']) { next[k + 'Seq'] = s; next[k] = this.phase === 'play' } }
    this.inputs.set(id, next)
  }
  held(id) { const input = this.inputs.get(id); return input && this.t - input.at <= .45 ? input : null }
  move(a, dt, dir, old = -1) { if (a.id) { const input = this.held(a.id); dir = input?.dir ?? -1; old = input?.old ?? -1 } return super.move(a, dt, dir, old) }
  out(a, by, reason) {
    if (!a.alive) return
    super.out(a, by, reason)
    a.reason = reason
    if (by && by !== a) by.kos = (by.kos || 0) + 1
  }
  tick(input = {}, dt = R.step) {
    if (this.phase === 'play') for (const a of this.actors) {
      if (!a.id || !a.alive) continue
      const pending = this.inputs.get(a.id); if (!pending) continue
      if (pending.bomb) { this.place(a); pending.bomb = false }
      if (pending.fire) { this.shoot(a); pending.fire = false }
    }
    super.tick(input, dt)
    if (this.phase === 'play') this.steps++
  }
  result() {
    const alive = this.actors.filter(a => a.alive)
    if (alive.length > 1 && this.time > eps) return
    this.winner = alive.length === 1 ? alive[0].id : null
    this.phase = this.winner === 0 ? 'win' : 'loss'
    this.reason = verdict(this.actors, this.winner, 0)
    this.event('over', this.p.i, null, { winner: this.winner })
    this.event(this.phase, this.p.i)
  }
  snapshot() {
    const id = a => a ? a.id : null
    return JSON.parse(JSON.stringify({
      v: 1, steps: this.steps, seq: this.seq, t: this.t, time: this.time, count: this.count, phase: this.phase, map: this.map, round: this.round,
      nextRing: this.nextRing, warn: this.warn, board: Array.from(this.board), winner: this.winner ?? null, over: this.winner !== undefined,
      actors: this.actors.map(a => ({ ...a, hand: a.hand?.uid ?? null })),
      props: [...this.props.values()].map(b => ({ ...b, a: id(b.a) })),
      hot: [...this.hot].map(([i, h]) => [i, { ...h, a: id(h.a) }]),
      loot: [...this.loot], shots: this.shots.map(s => ({ ...s, a: id(s.a) })),
      events: this.history,
    }))
  }
}

export function verdict(actors, winner, local) {
  if (winner === null || winner === undefined) return 'Nobody survived'
  if (winner === local) return 'Last one standing!'
  const me = actors.find(a => a.id === local), w = actors.find(a => a.id === winner)
  return (me?.reason ? me.reason + ' · ' : '') + cast[w.kind].name + ' wins'
}

// Render-only copy for a client. `local` is this player's id on the host.
export function hydrate(snap, local, prev = null) {
  if (snap?.v !== 1 || !Array.isArray(snap.actors) || !snap.actors[local]) throw new Error('Invalid match snapshot.')
  if (prev && snap.steps < prev.steps) return prev
  const swap = id => id === null || id === undefined ? id : id === local ? 0 : id === 0 ? local : id
  const view = prev ?? Object.create(Game.prototype)
  const old = prev ? prev.actors : []
  const actors = []
  for (const raw of snap.actors) {
    const id = swap(raw.id), a = old[id] ?? {}, shown = old[id] ? { x: a.x, y: a.y, walk: a.walk } : null
    Object.assign(a, raw, { id }); a.tx = raw.x; a.ty = raw.y
    if (shown && Math.hypot(shown.x - raw.x, shown.y - raw.y) < 2.5) { a.x = shown.x; a.y = shown.y; a.walk = shown.walk }
    a.px = a.x; a.py = a.y
    actors[id] = a
  }
  const bombs = new Map((prev ? [...prev.props.values()] : []).map(b => [b.uid, b]))
  view.props = new Map(snap.props.map(raw => { const b = bombs.get(raw.uid) ?? {}; Object.assign(b, raw, { a: actors[swap(raw.a)] }); return [b.i, b] }))
  const byUid = new Map([...view.props.values()].map(b => [b.uid, b]))
  for (const a of actors) a.hand = a.hand === null ? null : byUid.get(a.hand) ?? null
  view.hot = new Map(snap.hot.map(([i, h]) => [i, { ...h, a: actors[swap(h.a)] ?? null }]))
  view.loot = new Map(snap.loot)
  view.shots = snap.shots.map(s => ({ ...s, a: actors[swap(s.a)] }))
  for (const k of ['t', 'time', 'count', 'map', 'round', 'nextRing', 'warn', 'steps']) view[k] = snap[k]
  view.board = prev?.board?.constructor ? prev.board.constructor.from(snap.board) : Uint8Array.from(snap.board)
  view.actors = actors; view.p = actors[0]; view.scripted = true; view.online = true
  view.winner = snap.over ? swap(snap.winner) : undefined
  view.phase = snap.over ? (view.winner === 0 ? 'win' : 'loss') : snap.phase
  view.reason = snap.over ? verdict(actors, view.winner, 0) : ''
  view.score = actors[0].kos * 100
  view.events ??= []; view.drop ??= 0; view.uid ??= 0; view.seed ??= 0
  const after = prev?.seq ?? 0
  for (const e of snap.events) {
    if (e.seq <= after) continue
    const ev = { ...e, id: swap(e.id) }
    if ('by' in ev) ev.by = swap(ev.by)
    if (ev.type === 'win' || ev.type === 'loss') ev.type = view.phase
    if (ev.type === 'over') ev.winner = view.winner
    view.events.push(ev)
  }
  view.seq = snap.seq
  return view
}

// Between snapshots: walk fighters toward their tiles and run the clocks.
export function glide(view, dt) {
  dt = Math.max(0, Math.min(dt, .1))
  for (const a of view.actors) {
    const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy), step = Math.min(d, speed(a) * 1.12 * dt)
    if (d > 1e-6) { a.x += dx / d * step; a.y += dy / d * step; a.walk += step / cast[a.kind].stride }
    a.run = step > 1e-4 ? Math.min(1, a.run + dt * 18) : Math.max(0, a.run - dt * 10)
    a.px = a.x; a.py = a.y
  }
  if (view.phase === 'count') view.count = Math.max(0, view.count - dt)
  if (view.phase !== 'play') return
  view.t += dt; view.time = Math.max(0, view.time - dt)
  for (const b of view.props.values()) { b.age += dt; b.left = Math.max(.02, b.left - dt) }
  for (const s of view.shots) { s.age += dt; s.travel = Math.min(.99, s.travel + R.shot * dt) }
}
