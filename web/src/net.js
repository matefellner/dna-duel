// net.js — singleton WebSocket store for the multiplayer client
// Shared across the app via useSyncExternalStore

const TOKEN_KEY = 'dnaMp.token';

const NAME_KEY  = 'dnaMp.name';

export function getToken() {
  let t;
  try { t = localStorage.getItem(TOKEN_KEY); } catch {}
  if (!t) {
    t = crypto.randomUUID();
    try { localStorage.setItem(TOKEN_KEY, t); } catch {}
  }
  return t;
}

export function getStoredName() {
  try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
}

export function setStoredName(name) {
  try { localStorage.setItem(NAME_KEY, name); } catch {}
}

function getWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

// Module-level store — reference is replaced on every update so
// useSyncExternalStore's === check detects changes correctly.
let store = {
  connected: false,
  me: null,        // { name } — set after server confirms hello
  lobby: null,     // { rooms: [{code,host,humans,max}] }
  room: null,      // room state from server
  gameState: null, // state message from server
  error: null,     // last { code, msg } error
};

let ws          = null;
let reconnTimer = null;
let backoff     = 500;
let replaced    = false; // true when server sent error{replaced}; stops reconnect
let leftCode    = null;  // room we just left: its in-flight room/state messages are ignored
let leftWs      = null;  // socket the leave went out on

const listeners = new Set();

function emit() {
  for (const fn of listeners) fn(store);
}

function setState(update) {
  store = { ...store, ...update };
  emit();
}

export function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
    return true;
  }
  return false;
}

// Leave the current room; forget it locally right away so the lobby does not
// redirect back into it before the server's `lobby` message arrives.
export function leaveRoom() {
  send({ t: 'leave' });
  leftCode = store.room ? store.room.code : null;
  leftWs = ws;
  setState({ room: null, gameState: null });
}

// Deliberate join / create: lifts the "just left" filter.
export function joinRoom(code) {
  leftCode = null;
  return send({ t: 'join', code });
}

// Game modes a room can have (rules.js MODES); anything else is sent as 'versus'.
export const MODES = ['versus', 'teams', 'coop', 'infection', 'relay', 'boss'];

export function createRoom(isPublic, mode) {
  leftCode = null;
  return send({ t: 'create', public: isPublic, mode: MODES.includes(mode) ? mode : 'versus' });
}

// Host only, room not playing: switch the next match's mode (one of MODES).
export function setRoomMode(mode) {
  return send({ t: 'mode', mode });
}

// Room not playing: own team for the next teams match (0 = Team 1, 1 = Team 2).
export function setTeam(team) {
  return send({ t: 'team', team });
}

export function clearError() {
  if (store.error) setState({ error: null });
}

function handleMessage(msg) {
  switch (msg.t) {
    case 'me':
      setState({ me: { name: msg.name }, error: null });
      break;
    case 'lobby':
      // Only sent to connections outside a room: a kept room / game state would be stale.
      leftCode = null;
      setState({ lobby: msg, room: null, gameState: null });
      break;
    case 'room':
      if (leftCode && msg.code === leftCode) {
        // Sent before our leave arrived. If the socket dropped in between, the
        // leave may be lost and a reconnect restored the seat: leave again.
        if (ws !== leftWs) { leftWs = ws; send({ t: 'leave' }); }
        break;
      }
      // Another room (or a fresh waiting room): drop the previous game's state.
      setState(store.room && store.room.code === msg.code && msg.status !== 'waiting'
        ? { room: msg } : { room: msg, gameState: null });
      break;
    case 'state':
      if (leftCode) break;
      setState({ gameState: msg });
      break;
    case 'error':
      if (msg.code === 'replaced') {
        replaced = true;
        setState({ connected: false, me: null, lobby: null, room: null, gameState: null, error: msg });
      } else {
        setState({ error: msg });
      }
      break;
  }
}

function connect() {
  if (ws || replaced) return;
  ws = new WebSocket(getWsUrl());

  ws.onopen = () => {
    backoff = 500;
    setState({ connected: true, error: null });
    const name = getStoredName();
    if (name) {
      ws.send(JSON.stringify({ t: 'hello', token: getToken(), name }));
    }
  };

  ws.onmessage = ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleMessage(msg);
  };

  ws.onclose = () => {
    ws = null;
    if (replaced) return;
    setState({ connected: false, me: null, lobby: null, room: null, gameState: null });
    reconnTimer = setTimeout(() => {
      reconnTimer = null;
      backoff = Math.min(backoff * 2, 16000);
      connect();
    }, backoff);
  };

  ws.onerror = () => {};
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSnapshot() {
  return store;
}

// Start connecting immediately on import
connect();
