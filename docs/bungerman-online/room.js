// Online rooms shared by Bungerman 3D and Bungerman 3D Reimagined.
// Same Firebase project and room list as the 2D game; every room carries a
// `game` tag so a code only opens in the version that created it.
import { firebaseConfig } from '../bungerman/firebase-config.js?v=mp15';
export const SKINS = ['peanut', 'hutch', 'ninja', 'tpain'];
const SDK = 'https://www.gstatic.com/firebasejs/13.0.0/';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const deadline = (promise, label) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' timed out. Please try again.')), 12000))]);
export const cleanCode = value => String(value).trim().toUpperCase().replace(/[^A-Z2-9]/g, '');
export function members(room) { return Object.entries(room?.players || {}).filter(([, p]) => p?.uid).map(([slot, p]) => ({ ...p, slot: Number(slot) })).sort((a, b) => a.slot - b.slot); }
export function allReady(room) { const list = members(room); return list.length >= 2 && list.length <= 4 && list.every(p => p.ready === true); }
export function nextPhase(room, now) {
  if (room?.closed) return null;
  if (room.phase?.name === 'lobby' && allReady(room)) return { name: 'countdown', startAt: now + 3000 };
  if (room.phase?.name === 'countdown') { if (!allReady(room)) return { name: 'lobby', startAt: 0 }; if (now >= room.phase.startAt) return { name: 'playing', startAt: room.phase.startAt }; }
  return null;
}

export class OnlineRoom {
  constructor(game, onRoom, onError) { Object.assign(this, { game, onRoom, onError, unsub: [], offset: 0, code: null, slot: null, phaseBusy: false }); }
  async connect() {
    if (this.db) return;
    const [app, auth, db] = await deadline(Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-database.js')]), 'Connecting');
    this.sdk = db;
    const instance = app.getApps()[0] || app.initializeApp(firebaseConfig);
    this.auth = auth.getAuth(instance); await auth.setPersistence(this.auth, auth.inMemoryPersistence);
    this.uid = (await deadline(auth.signInAnonymously(this.auth), 'Sign in')).user.uid;
    this.db = db.getDatabase(instance);
    this.offsetStop = db.onValue(db.ref(this.db, '.info/serverTimeOffset'), snap => this.offset = snap.val() || 0);
  }
  now() { return Date.now() + this.offset; }
  path(path = '') { return this.sdk.ref(this.db, 'bungermanRooms/' + this.code + (path ? '/' + path : '')); }
  async create(character, mapId) {
    await this.connect();
    for (let attempt = 0; attempt < 5; attempt++) {
      this.code = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => LETTERS[n % LETTERS.length]).join('');
      const room = { game: this.game, host: this.uid, createdAt: this.now(), mapId, seed: crypto.getRandomValues(new Uint32Array(1))[0], phase: { name: 'lobby', startAt: 0 }, players: { 0: { uid: this.uid, character, ready: false } }, closed: false };
      const result = await deadline(this.sdk.runTransaction(this.path(), old => old ? undefined : room, { applyLocally: false }), 'Create room');
      if (result.committed) { this.slot = 0; await this.watch(); return; }
    }
    throw new Error('Could not create a room. Try again.');
  }
  async join(code, character) {
    await this.connect();
    code = cleanCode(code); if (code.length !== 6) throw new Error('Enter the six-character room code.');
    this.code = code;
    const room = (await deadline(this.sdk.get(this.path()), 'Find room')).val();
    if (!room || room.closed) throw new Error('Room not found or closed.');
    if ((room.game || '2d') !== this.game) throw new Error('That code is for a different version of Bungerman.');
    if (room.phase?.name !== 'lobby') throw new Error('This match has already started.');
    if (this.now() - room.createdAt > 7200000) throw new Error('This room has expired.');
    const result = await deadline(this.sdk.runTransaction(this.path(), current => {
      if (current === null) return current;
      if (current.closed || current.phase?.name !== 'lobby' || current.game !== this.game) return;
      const players = current.players || {};
      if (Object.values(players).some(p => p?.uid === this.uid)) return;
      const slot = [0, 1, 2, 3].find(n => !players[n]); if (slot === undefined) return;
      return { ...current, players: { ...players, [slot]: { uid: this.uid, character, ready: false } } };
    }, { applyLocally: false }), 'Join room');
    if (!result.committed) throw new Error('Room full, closed, or already starting.');
    this.slot = members(result.snapshot.val()).find(p => p.uid === this.uid).slot;
    await this.watch();
  }
  async watch() {
    const { onDisconnect, onValue } = this.sdk;
    this.disconnect = onDisconnect(this.path('players/' + this.slot)); await this.disconnect.remove();
    this.unsub.push(onValue(this.path(), snap => {
      this.room = snap.val();
      if (!this.room || this.room.closed) { this.onError(new Error('The host closed the room.')); return; }
      this.onRoom(this.room);
    }, error => this.onError(error)));
    if (this.slot === 0) { this.hostDisconnect = onDisconnect(this.path('closed')); await this.hostDisconnect.set(true); }
  }
  get isHost() { return this.room?.host === this.uid; }
  async select(character) {
    if (!SKINS.includes(character)) return;
    const result = await this.sdk.runTransaction(this.path('players/' + this.slot), p => p && !p.ready && this.room?.phase?.name === 'lobby' ? { ...p, character } : undefined, { applyLocally: false });
    if (!result.committed) throw new Error('Unready before changing fighters.');
  }
  async setMap(mapId) { if (this.isHost && this.room?.phase?.name === 'lobby') await this.sdk.set(this.path('mapId'), mapId); }
  async ready() { await this.sdk.runTransaction(this.path('players/' + this.slot), p => p && ['lobby', 'countdown'].includes(this.room?.phase?.name) ? { ...p, ready: !p.ready } : undefined, { applyLocally: false }); }
  async tick() {
    if (!this.isHost || this.phaseBusy || !this.room) return;
    if (!nextPhase(this.room, this.now())) return;
    this.phaseBusy = true;
    try { await this.sdk.runTransaction(this.path(), current => { const next = current && nextPhase(current, this.now()); return next ? { ...current, phase: next } : undefined; }, { applyLocally: false }); }
    catch (error) { this.onError(error); } finally { this.phaseBusy = false; }
  }
  sendInput(input) {
    if (!this.code || this.room?.phase?.name !== 'playing') return;
    return this.sdk.set(this.path('inputs/' + this.slot), { dx: input.dx || 0, dy: input.dy || 0, bombSeq: input.bombSeq || 0, rpgSeq: input.rpgSeq || 0, at: this.now() }).catch(error => this.onError(error));
  }
  publish(snapshot) { return this.sdk.set(this.path('state'), { json: JSON.stringify(snapshot), sentAt: this.now() }).catch(error => this.onError(error)); }
  async rematch(winnerSlot) {
    if (!this.isHost) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const result = await this.sdk.runTransaction(this.path(), current => {
      if (current?.host !== this.uid || current.phase?.name !== 'playing') return;
      const wins = { ...current.wins }, winner = current.players?.[winnerSlot];
      if (winner) wins[winner.uid] = (wins[winner.uid] || 0) + 1;
      const players = Object.fromEntries(Object.entries(current.players || {}).map(([slot, p]) => [slot, { ...p, ready: false }]));
      return { ...current, seed, wins, players, phase: { name: 'lobby', startAt: 0 }, state: null, inputs: null };
    }, { applyLocally: false });
    if (!result.committed) throw new Error('Wait for this match to finish.');
  }
  async leave() {
    const code = this.code; this.unsub.splice(0).forEach(stop => stop());
    if (code && this.db && this.slot !== null) {
      try { if (this.isHost) await this.sdk.set(this.path('closed'), true); await this.sdk.remove(this.path('players/' + this.slot)); await this.disconnect?.cancel(); await this.hostDisconnect?.cancel(); } catch { }
    }
    this.code = null; this.slot = null; this.room = null; this.offsetStop?.();
  }
}
