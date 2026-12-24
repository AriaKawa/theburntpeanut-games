// Online match for Bungerman 3D. The host runs these rules; everyone else draws
// the host's snapshots through hydrate(). Slots, positions and health always come
// from the host: an input packet only carries a held direction and press counters.
import { Game, CAST } from './engine.js?v=20261224-online';

const SPAWNS = [[1, 1], [11, 9], [11, 1], [1, 9]];
const FIELDS = ['grid', 'safeZones', 'bombs', 'rockets', 'wallWarnings', 'closedRing', 'nextWallAt', 'lootCount', 'rain', 'rainClock', 'overtime', 'flames', 'pickups', 'time', 'elapsed', 'countdown', 'damageReason', 'mapId', 'round', 'score', 'serial'];

export class OnlineMatch extends Game {
  constructor({ players, seed = 9187, mapId = 'garden' }) {
    const sorted = [...players].sort((a, b) => a.slot - b.slot);
    if (sorted.length < 2 || sorted.length > 4 || sorted.some(p => !Number.isInteger(p.slot) || p.slot < 0 || p.slot > 3 || !CAST[p.character] || !p.id)) throw new Error('Invalid match roster.');
    super(sorted[0].character, seed, mapId);
    const template = { ...this.player };
    this.actors = sorted.map(p => { const [x, y] = SPAWNS[p.slot]; return { ...template, x, y, rx: x, ry: y, id: p.id, slot: p.slot, character: p.character, hp: 1, inv: 1.2, cooldown: 0, kills: 0, rangeUp: 0, rpgAmmo: 0, rpgCooldown: 0, speedBoost: 0 }; });
    this.player = this.actors[0]; this.bots = this.actors.slice(1);
    this.time = 120; this.inputs = new Map(); this.history = []; this.eventSeq = 0; this.tick = 0; this.winnerSlot = null; this.online = true;
  }
  emit(type, data = {}) {
    if (['lost', 'won', 'roundWon'].includes(type)) return;
    const event = { type, ...data, seq: ++this.eventSeq };
    this.events.push(event); this.history?.push(event);
    if (this.history?.length > 160) this.history.splice(0, this.history.length - 160);
  }
  setInput(slot, packet = {}) {
    if (!this.actors.some(p => p.slot === slot) || !packet || typeof packet !== 'object') return false;
    const old = this.inputs.get(slot) ?? { bombSeq: 0, rpgSeq: 0, bombPending: false, rpgPending: false };
    const dx = Number.isFinite(packet.dx) ? Math.sign(packet.dx) : 0, dy = dx ? 0 : Number.isFinite(packet.dy) ? Math.sign(packet.dy) : 0;
    const next = { ...old, dx, dy, received: this.elapsed };
    for (const kind of ['bomb', 'rpg']) { const seq = packet[kind + 'Seq']; if (Number.isSafeInteger(seq) && seq > old[kind + 'Seq']) { next[kind + 'Seq'] = seq; next[kind + 'Pending'] = this.status === 'playing'; } }
    this.inputs.set(slot, next); return true;
  }
  direction(entity) { const input = this.inputs.get(entity.slot); return input && this.elapsed - input.received <= .45 ? input : {}; }
  think(entity) { const input = this.direction(entity); if (input.dx || input.dy) this.move(entity, input.dx || 0, input.dy || 0); }
  hit(entity, reason, owner) {
    if (!entity.alive || entity.inv > 0) return;
    entity.hp = 0; entity.alive = false; entity.inv = 0; entity.deathReason = reason;
    this.emit('hit', { x: entity.x, y: entity.y, slot: entity.slot, player: entity === this.player, reason });
    this.emit('death', { x: entity.x, y: entity.y, slot: entity.slot, player: entity === this.player, character: entity.character });
    if (owner && owner !== entity && !owner.environment) owner.kills = (owner.kills ?? 0) + 1;
  }
  fireRpg(owner = this.player) { const fired = super.fireRpg(owner); if (fired) this.rockets.at(-1).id = ++this.serial; return fired; }
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0 || this.status === 'finished') return;
    for (const actor of this.actors) {
      const input = this.inputs.get(actor.slot); if (!input) continue;
      if (input.bombPending && this.status === 'playing') { this.plantBomb(actor); input.bombPending = false; }
      if (input.rpgPending && this.status === 'playing') { this.fireRpg(actor); input.rpgPending = false; }
    }
    super.update(dt, this.direction(this.player));
    if (this.status === 'countdown') return;
    this.tick++;
    const survivors = this.actors.filter(e => e.alive);
    if (survivors.length <= 1 || this.time <= 0) {
      this.status = 'finished'; this.winnerSlot = survivors.length === 1 ? survivors[0].slot : null;
      this.emit('matchEnd', { winnerSlot: this.winnerSlot });
    } else this.status = 'playing';
  }
  snapshot() {
    const data = { version: 1, tick: this.tick, actors: this.actors, events: this.history, eventSeq: this.eventSeq, winnerSlot: this.winnerSlot, status: this.status };
    for (const k of FIELDS) data[k] = this[k];
    return JSON.parse(JSON.stringify(data, (key, value) => ['owner', 'entity'].includes(key) && value ? value.environment ? { environment: true } : { actorSlot: value.slot } : value));
  }
}

// Render-only copy for a client. Actor, bomb, rocket, pickup and warning objects
// keep their identity between snapshots, so the scene's pools and the paper
// animation states carry on smoothly instead of restarting ten times a second.
const keys = { bombs: b => b.x + ',' + b.y, rockets: r => 'r' + r.id, pickups: p => p.x + ',' + p.y + ',' + p.type, wallWarnings: w => w.x + ',' + w.y };
export function hydrate(snapshot, localSlot, previous = null) {
  if (snapshot?.version !== 1 || !Array.isArray(snapshot.actors) || !snapshot.actors.some(a => a.slot === localSlot)) throw new Error('Invalid match snapshot.');
  if (previous && snapshot.tick < previous.networkTick) return previous;
  const view = previous ?? Object.create(Game.prototype);
  const existing = new Map((previous ? [previous.player, ...previous.bots] : []).map(a => [a.slot, a]));
  const actors = snapshot.actors.map(raw => { const actor = existing.get(raw.slot) ?? {}, rx = actor.rx, ry = actor.ry; Object.assign(actor, raw); if (rx !== undefined && Math.hypot(raw.x - rx, raw.y - ry) < 2.5) { actor.rx = rx; actor.ry = ry; } return actor; });
  const bySlot = new Map(actors.map(a => [a.slot, a]));
  const revive = value => { if (!value || typeof value !== 'object') return value; if ('actorSlot' in value) return bySlot.get(value.actorSlot) ?? null; if (value.environment && Object.keys(value).length === 1) return view.rainOwner; if (Array.isArray(value)) return value.map(revive); return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v)])); };
  view.rainOwner ??= { environment: true };
  for (const [key, value] of Object.entries(snapshot)) {
    if (['actors', 'events', 'status'].includes(key)) continue;
    const fresh = revive(value);
    if (keys[key] && Array.isArray(fresh)) {
      const old = new Map((view[key] ?? []).map(o => [keys[key](o), o]));
      view[key] = fresh.map(o => { const kept = old.get(keys[key](o)); return kept ? Object.assign(kept, o) : o; });
    } else view[key] = fresh;
  }
  view.player = bySlot.get(localSlot); view.bots = actors.filter(a => a !== view.player); view.character = view.player.character;
  view.networkTick = snapshot.tick;
  const after = previous?.lastEventSeq ?? 0;
  const events = (snapshot.events ?? []).filter(e => e.seq > after).map(e => {
    const event = revive(e);
    if (Number.isInteger(event.slot)) event.player = event.slot === localSlot;
    if (event.type === 'pickup') event.player = event.owner === view.player;
    if (event.type === 'matchEnd') event.type = event.winnerSlot === localSlot ? 'won' : 'lost';
    return event;
  });
  view.events = [...(previous?.events ?? []), ...events]; view.lastEventSeq = snapshot.eventSeq ?? 0;
  view.status = snapshot.status === 'finished' ? (snapshot.winnerSlot === localSlot ? 'won' : 'lost') : snapshot.status;
  view.winnerSlot = snapshot.winnerSlot; view.isDraw = snapshot.status === 'finished' && snapshot.winnerSlot === null;
  view.online = true;
  return view;
}

// Between snapshots a client only glides fighters toward their tiles and runs
// the clocks down, so fuses and flames stay smooth. It never decides anything.
export function glide(view, dt) {
  dt = Math.max(0, Math.min(dt, .05));
  for (const a of [view.player, ...view.bots]) {
    const distance = Math.hypot(a.x - a.rx, a.y - a.ry), step = Math.min(distance, view.speedFor(a) * dt);
    if (distance) { a.rx += (a.x - a.rx) / distance * step; a.ry += (a.y - a.ry) / distance * step; }
  }
  if (view.status === 'countdown') view.countdown = Math.max(0, view.countdown - dt);
  if (view.status !== 'playing') return;
  for (const b of view.bombs) b.fuse = Math.max(.02, b.fuse - dt);
  for (const f of view.flames) f.life = Math.max(0, f.life - dt);
  view.time = Math.max(0, view.time - dt); view.elapsed += dt;
}
