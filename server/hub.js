'use strict';

// ---- constants (one place for all tasks) ----
const TURN_MS       = 60000;
const BOT_STEP_MS   = 700;
const ZOMBIE_STEP_MS = 500;   // one zombie per beat in the co-op zombie phase (base beat)
const ZOMBIE_HIT_MS  = 250;   // + per hit / mine step-on / death the beat shows
const ZOMBIE_BEAT_MAX_MS = 1500;
const GRACE_MS      = 15000;
const ENDED_TTL_MS  = 600000;
const ABANDON_MS    = 120000;
const MAX_ROOMS     = 200;
const MAX_MSG_BYTES = 1024;
const RATE          = 20;

const SEQ        = 'ACTG';
const GAME_SEATS = 4;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const NAME_RE    = /^[\p{L}\p{N} _-]{3,16}$/u;

const { createGame } = require('./game.js');

// ---- hub factory ----
function createHub({ rules, rng, log } = {}) {
  if (typeof rng !== 'function') rng = () => Math.random();
  if (typeof log !== 'function') log = err => console.error('[hub]', err);
  const MODES = rules.MODES;   // 'versus' | 'coop' | 'teams' | 'infection' | 'relay' | 'boss' (rules.js)

  const conns      = new Map(); // cid  -> conn
  const rooms      = new Map(); // code -> room
  const tokenToConn = new Map(); // token -> cid (live connection only)
  let gameCount = 0;              // with the start time: a unique id per match (room.gameId)

  let _nextCid = 1;
  function newCid() { return String(_nextCid++); }

  // Generate a unique 4-char room code using rng
  function genCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () =>
        CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)]
      ).join('');
    } while (rooms.has(code));
    return code;
  }

  // Send a message to a connection (no-op if cid not found)
  function sendTo(cid, obj) {
    const conn = conns.get(cid);
    if (conn) conn.send(obj);
  }

  // Humans holding a seat for the next match (waiting: everyone; ended:
  // match players who did not leave + newcomers).
  const holdsNext = s => s.human && !s.left;
  const nextHumans = room => room.seats.filter(holdsNext).length;
  const joinable = room => room.status !== 'playing' && nextHumans(room) < GAME_SEATS;
  // Teams-mode pick (0/1) of a new human seat: the team with fewer next-match humans, ties → 0.
  // Every human seat carries one in every mode (the host may switch to teams later).
  function defaultTeam(room) {
    const n = [0, 0];
    for (const s of room.seats) if (holdsNext(s)) n[s.team === 1 ? 1 : 0]++;
    return n[1] < n[0] ? 1 : 0;
  }

  // Run a timer callback; an exception is logged and kills only its room.
  function guarded(room, fn) {
    return (...args) => {
      try { fn(...args); }
      catch (err) { log(err); if (room) deleteRoom(room); }
    };
  }

  // Build lobby list: public, not-full rooms that are waiting or ended
  function getLobbyList() {
    const list = [];
    for (const r of rooms.values()) {
      if (r.public && joinable(r)) {
        const hostSeat = r.seats[r.hostSeat];
        list.push({
          code: r.code,
          host: hostSeat ? hostSeat.name : '',
          humans: nextHumans(r),
          max: GAME_SEATS,
          mode: r.mode
        });
      }
    }
    return list;
  }

  // Build active list: public rooms currently being played
  function getActiveList() {
    const list = [];
    for (const r of rooms.values()) {
      if (r.public && r.status === 'playing') {
        const hostSeat = r.seats[r.hostSeat];
        const humans = r.seats.slice(0, GAME_SEATS).filter(s => s.human && !s.left && s.connected).length;
        list.push({
          code: r.code,
          host: hostSeat ? hostSeat.name : '',
          humans,
          bots:   GAME_SEATS - humans,   // every match seat not held by a connected human (incl. taken-over seats)
          round:  r.game ? r.game.getRound() : 0,
          mode:   r.mode,
          open:   nextHumans(r) < GAME_SEATS   // spectator slot available
        });
      }
    }
    return list;
  }

  // Send lobby to every connected non-room connection that has said hello
  function broadcastLobby() {
    const rooms_list = getLobbyList();
    const active = getActiveList();
    for (const conn of conns.values()) {
      if (conn.name && !conn.roomCode) {
        conn.send({ t: 'lobby', rooms: rooms_list, active });
      }
    }
  }

  // Send room state to every connected seat in the room
  function sendRoom(room) {
    for (const seat of room.seats) {
      if (!seat.cid || !seat.connected) continue;
      const payload = {
        t:        'room',
        code:     room.code,
        public:   room.public,
        mode:     room.mode,
        status:   room.status,
        hostSeat: room.hostSeat,
        seq:      SEQ,
        seats:    room.seats.map(s => ({
          name:      s.name,
          human:     s.human,
          isBot:     s.isBot,
          connected: s.connected,
          next:      holdsNext(s),
          team:      s.team === 0 || s.team === 1 ? s.team : null,   // teams pick (humans; bots in a teams match)
          you:       s === seat
        })),
        winner:   room.winner,
        result:   room.result,   // co-op / teams / infection result of the last match (game.getResult, has .mode), else null
        gameId:   room.gameId || null   // id of the current / last match (clients key their record by it)
      };
      sendTo(seat.cid, payload);
    }
  }

  // Find first disconnected seat with matching token (for grace-period reconnect)
  function findDisconnectedSeat(token) {
    for (const room of rooms.values()) {
      const seat = room.seats.find(s => s.token === token && !s.connected);
      if (seat) return { room, seat };
    }
    return null;
  }

  // Suffix a name so it is unique within the room (≤16 chars)
  function suffixName(name, room) {
    const taken = new Set(room.seats.map(s => s.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) {
      const suffix  = ` ${n}`;
      const base    = name.substring(0, 16 - suffix.length);
      const candidate = base + suffix;
      if (!taken.has(candidate)) return candidate;
    }
  }

  // Remove a seat from a room immediately (or start grace on disconnect)
  function removeFromRoom(cid, room, { disconnect = false } = {}) {
    const idx = room.seats.findIndex(s => s.cid === cid);
    if (idx === -1) return;
    const seat = room.seats[idx];

    if (disconnect && room.status === 'waiting') {
      // Start grace-period: seat stays, connection marked as gone
      seat.connected = false;
      if (seat.graceTimer) clearTimeout(seat.graceTimer);
      seat.graceTimer = setTimeout(guarded(room, () => {
        // Grace expired — free the seat
        const r = rooms.get(room.code);
        if (!r) return;
        const sIdx = r.seats.indexOf(seat);
        if (sIdx === -1) return;
        seat.graceTimer = null;
        r.seats.splice(sIdx, 1);
        if (r.seats.length === 0) {
          rooms.delete(r.code);
          broadcastLobby();
          return;
        }
        // Adjust hostSeat
        if (sIdx === r.hostSeat) {
          r.hostSeat = Math.min(sIdx, r.seats.length - 1);
        } else if (sIdx < r.hostSeat) {
          r.hostSeat = Math.max(0, r.hostSeat - 1);
        }
        sendRoom(r);
        broadcastLobby();
      }), GRACE_MS);

      // Notify other members that this seat is now disconnected
      sendRoom(room);
      return; // conn.roomCode stays; conn is about to be deleted by handleClose
    }

    // Immediate removal
    if (seat.graceTimer) {
      clearTimeout(seat.graceTimer);
      seat.graceTimer = null;
    }
    room.seats.splice(idx, 1);

    const conn = conns.get(cid);
    if (conn) conn.roomCode = null;

    if (room.seats.length === 0) {
      rooms.delete(room.code);
      broadcastLobby();
      return;
    }

    // Host handover
    if (idx === room.hostSeat) {
      room.hostSeat = Math.min(idx, room.seats.length - 1);
    } else if (idx < room.hostSeat) {
      room.hostSeat = Math.max(0, room.hostSeat - 1);
    }

    sendRoom(room);
    broadcastLobby();
  }

  // ---- message handlers ----

  function handleHello(cid, obj) {
    const conn = conns.get(cid);
    if (!conn) return;

    const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!NAME_RE.test(rawName)) {
      sendTo(cid, { t: 'error', code: 'name', msg: 'Érvénytelen név (3–16 karakter: betű, szám, szóköz, _ -).' });
      return;
    }

    const token = typeof obj.token === 'string' && obj.token ? obj.token : null;

    // Identity change: the seat held under the previous token is given up
    // (otherwise it would linger with this cid and never be freed).
    if (token !== conn.token) {
      leaveCurrent(conn);
      if (conn.token && tokenToConn.get(conn.token) === cid) tokenToConn.delete(conn.token);
    }

    // Active connection takeover: same token already connected elsewhere
    if (token) {
      const oldCid = tokenToConn.get(token);
      if (oldCid && oldCid !== cid) {
        const oldConn = conns.get(oldCid);
        if (oldConn) {
          oldConn.send({ t: 'error', code: 'replaced', msg: 'Egy másik lapon megnyitottad a játékot.' });
          // Transfer room membership to new connection
          if (oldConn.roomCode) {
            const room = rooms.get(oldConn.roomCode);
            if (room) {
              const seat = room.seats.find(s => s.cid === oldCid);
              if (seat) {
                if (seat.graceTimer) { clearTimeout(seat.graceTimer); seat.graceTimer = null; }
                seat.cid = cid;
                seat.connected = true;
                conn.roomCode = oldConn.roomCode;
              }
            }
            oldConn.roomCode = null;
          }
          conns.delete(oldCid);
        }
        tokenToConn.delete(token);
      }
    }

    conn.token = token;
    conn.name  = rawName;
    if (token) tokenToConn.set(token, cid);

    // Grace-period reconnect: find a disconnected seat for this token
    if (token && !conn.roomCode) {
      const found = findDisconnectedSeat(token);
      if (found) {
        const { room, seat } = found;
        sendTo(cid, { t: 'me', name: seat.name });
        attachSeat(room, seat, cid);
        return;
      }
    }

    sendTo(cid, { t: 'me', name: rawName });

    // If we took over a live seat, send room state
    if (conn.roomCode) {
      const room = rooms.get(conn.roomCode);
      if (room) {
        sendRoom(room);
        if (room.game) {
          const idx = room.seats.findIndex(s => s.cid === cid);
          sendTo(cid, room.game.stateMsg([], idx >= 0 && idx < GAME_SEATS ? idx : -1));
        }
        return;
      }
      conn.roomCode = null;
    }

    // No room: send current lobby
    sendTo(cid, { t: 'lobby', rooms: getLobbyList(), active: getActiveList() });
  }

  function handleCreate(cid, obj) {
    const conn = conns.get(cid);
    if (!conn) return;

    if (rooms.size >= MAX_ROOMS) {
      sendTo(cid, { t: 'error', code: 'limit', msg: 'Túl sok szoba van nyitva, próbálj később.' });
      return;
    }

    if (obj.mode !== undefined && !MODES.includes(obj.mode)) { sendInvalid(cid); return; }

    // Leave current room first
    leaveCurrent(conn);

    const isPublic = typeof obj.public === 'boolean' ? obj.public : true;
    const code  = genCode();
    const room  = {
      code,
      public: isPublic,
      mode:   obj.mode || 'versus',
      result: null,
      status: 'waiting',
      hostSeat: 0,
      seq:    SEQ,
      seats:  [],
      winner: null
    };
    const seat = {
      name: conn.name, human: true, isBot: false, connected: true,
      cid, token: conn.token, graceTimer: null, team: 0
    };
    room.seats.push(seat);
    rooms.set(code, room);
    conn.roomCode = code;

    sendRoom(room);
    broadcastLobby();
  }

  function handleJoin(cid, obj) {
    const conn = conns.get(cid);
    if (!conn) return;

    const code = typeof obj.code === 'string' ? obj.code.toUpperCase() : '';
    const room = rooms.get(code);

    if (!room) {
      sendTo(cid, { t: 'error', code: 'nosuch', msg: 'Nincs ilyen szoba.' });
      return;
    }

    // Token already holds a seat in this room → idempotent re-join (any status)
    if (conn.token) {
      const seat = room.seats.find(s => s.token === conn.token);
      if (seat) {
        if (conn.roomCode && conn.roomCode !== code) leaveCurrent(conn);
        attachSeat(room, seat, cid);
        return;
      }
    }

    if (room.status === 'playing') {
      if (nextHumans(room) >= GAME_SEATS) {
        sendTo(cid, { t: 'error', code: 'full', msg: 'A szoba tele van.' });
        return;
      }
      // Join as spectator: append after the 4 match seats, like ended-room newcomers.
      leaveCurrent(conn);
      const name = suffixName(conn.name, room);
      const seat = {
        name, human: true, isBot: false, connected: true,
        cid, token: conn.token, graceTimer: null, team: defaultTeam(room)   // for the rematch
      };
      conn.roomCode = code;
      room.seats = room.seats.concat(seat);
      clearTimeout(room.abandonTimer);  // I1: spectator presence cancels the abandon timer
      room.abandonTimer = null;
      fixHost(room);
      sendRoom(room);
      sendTo(cid, room.game.stateMsg([], -1));   // spectator
      broadcastLobby();
      return;
    }

    if (!joinable(room)) {
      sendTo(cid, { t: 'error', code: 'full', msg: 'A szoba tele van.' });
      return;
    }

    // Leave current room
    leaveCurrent(conn);

    const name = suffixName(conn.name, room);
    const seat = {
      name, human: true, isBot: false, connected: true,
      cid, token: conn.token, graceTimer: null, team: defaultTeam(room)
    };
    conn.roomCode = code;
    if (room.status === 'ended') {
      // Newcomer after a match: appended after the 4 match seats (a new array,
      // so the finished game's broadcast list stays the match players only).
      room.seats = room.seats.concat(seat);
      clearTimeout(room.abandonTimer);
      room.abandonTimer = null;
      fixHost(room);
    } else {
      room.seats.push(seat);
    }

    sendRoom(room);
    broadcastLobby();
  }

  function handleLeave(cid) {
    const conn = conns.get(cid);
    if (!conn || !conn.roomCode) return;
    leaveCurrent(conn);
    // broadcastLobby is called inside the leave paths (which also sends lobby to this conn)
  }

  // ---- games (playing / ended rooms) ----

  function sendInvalid(cid) {
    sendTo(cid, { t: 'error', code: 'invalid', msg: 'Érvénytelen üzenet ebben az állapotban.' });
  }

  // Leave whatever room this connection is in (any status).
  function leaveCurrent(conn) {
    if (!conn.roomCode) return;
    const room = rooms.get(conn.roomCode);
    if (!room) { conn.roomCode = null; return; }
    if (room.status === 'waiting') { removeFromRoom(conn.cid, room); return; }
    const seat = room.seats.find(s => s.cid === conn.cid);
    if (seat) leaveGameSeat(room, seat);
    else conn.roomCode = null;
  }

  // Delete a room and every timer it owns; members go back to the lobby.
  function deleteRoom(room) {
    if (rooms.get(room.code) !== room) return;
    clearTimeout(room.abandonTimer);
    clearTimeout(room.endedTimer);
    room.abandonTimer = room.endedTimer = null;
    if (room.game) room.game.dispose();
    for (const s of room.seats) {
      if (s.graceTimer) { clearTimeout(s.graceTimer); s.graceTimer = null; }
      const c = s.cid && conns.get(s.cid);
      if (c && c.roomCode === room.code) c.roomCode = null;
    }
    rooms.delete(room.code);
    broadcastLobby();
  }

  // Host must be a connected human seat, preferring match seats (idx < GAME_SEATS) over spectators:
  // a spectator holds host only while no match seat is connected (a reconnecting player takes it back).
  function fixHost(room) {
    const ok = s => s && s.human && s.connected;
    const h = room.seats[room.hostSeat];
    const m = room.seats.findIndex((s, i) => i < GAME_SEATS && ok(s));
    if (ok(h) && (room.hostSeat < GAME_SEATS || m < 0)) return;
    const i = m >= 0 ? m : room.seats.findIndex(ok);
    if (i >= 0) room.hostSeat = i;
  }

  // No connected human in a playing/ended room for ABANDON_MS → delete.
  // (Spans the playing→ended transition: bot-run games end within ~1 min.)
  function checkAbandon(room) {
    if (room.status === 'waiting' || room.abandonTimer) return;
    if (room.seats.some(s => s.human && s.connected)) return;
    room.abandonTimer = setTimeout(guarded(room, () => deleteRoom(room)), ABANDON_MS);
  }

  // Disconnected spectator (idx >= GAME_SEATS) or ended-room newcomer: remove after GRACE_MS.
  // attachSeat already clears graceTimer on reconnect.
  function startSpectatorGrace(room, seat) {
    if (seat.graceTimer) clearTimeout(seat.graceTimer);
    seat.graceTimer = setTimeout(guarded(room, () => {
      seat.graceTimer = null;
      if (rooms.get(room.code) !== room) return;
      if (!seat.connected) leaveGameSeat(room, seat);
    }), GRACE_MS);
  }

  // Disconnected human in a running game: bot takes over after GRACE_MS.
  // Only for match seats (idx < GAME_SEATS); spectator seats must not be passed here.
  function startGameGrace(room, seat) {
    if (seat.graceTimer) clearTimeout(seat.graceTimer);
    const game = room.game;
    seat.graceTimer = setTimeout(guarded(room, () => {
      seat.graceTimer = null;
      if (rooms.get(room.code) !== room || room.game !== game || room.status !== 'playing') return;
      const pid = room.seats.indexOf(seat);
      if (pid < 0 || pid >= GAME_SEATS || seat.connected) return;
      game.takeover(pid);
      sendRoom(room);
      game.flush();
    }), GRACE_MS);
  }

  // A seat's connection is back (hello reconnect or join with the same token).
  function attachSeat(room, seat, cid) {
    if (seat.graceTimer) { clearTimeout(seat.graceTimer); seat.graceTimer = null; }
    seat.cid       = cid;
    seat.connected = true;
    conns.get(cid).roomCode = room.code;
    if (room.status === 'waiting') { sendRoom(room); return; }
    clearTimeout(room.abandonTimer);
    room.abandonTimer = null;
    const idx = room.seats.indexOf(seat);
    if (room.status === 'playing' && idx < GAME_SEATS) room.game.humanBack(idx);
    fixHost(room);
    sendRoom(room);
    room.game.flush();
    if (room.public && room.status === 'playing') broadcastLobby(); // human regained
  }

  // Connection closed while playing/ended: seat stays, marked disconnected.
  function gameSeatGone(room, cid) {
    const seat = room.seats.find(s => s.cid === cid && s.connected);
    if (!seat) return;
    seat.connected = false;
    const idx = room.seats.indexOf(seat);
    if (room.status === 'playing') {
      if (idx < GAME_SEATS) {
        startGameGrace(room, seat);        // match seat: bot takeover after grace
      } else {
        startSpectatorGrace(room, seat);   // spectator: remove after grace (I2)
      }
    } else if (room.status === 'ended' && idx >= GAME_SEATS) {
      startSpectatorGrace(room, seat);     // ended-room newcomer: remove after grace (I2)
    }
    fixHost(room);
    checkAbandon(room);
    sendRoom(room);
    if (room.public && room.status === 'playing') broadcastLobby(); // human lost
  }

  // Explicit leave from playing/ended: seat goes to a bot for good.
  function leaveGameSeat(room, seat) {
    if (seat.graceTimer) { clearTimeout(seat.graceTimer); seat.graceTimer = null; }
    const c = seat.cid && conns.get(seat.cid);
    if (c && c.roomCode === room.code) c.roomCode = null;
    const idx = room.seats.indexOf(seat);
    if (idx >= GAME_SEATS) {
      // Spectator seat (newcomer in ended or playing room): not a match seat, just remove.
      const hostObj = room.seats[room.hostSeat];  // M1: capture before filter
      room.seats = room.seats.filter(s => s !== seat);
      room.hostSeat = Math.max(0, room.seats.indexOf(hostObj));  // M1: re-index after filter
      seat.cid = null;
      seat.token = null;
      seat.connected = false;
      seat.left = true;
      if (!room.seats.some(s => s.human && !s.left)) { deleteRoom(room); return; }
      fixHost(room);
      checkAbandon(room);
      sendRoom(room);
      broadcastLobby();
      return;
    }
    seat.cid = null;
    seat.token = null;
    seat.connected = false;
    seat.left = true;
    if (!room.seats.some(s => s.human && !s.left)) { deleteRoom(room); return; }
    if (room.status === 'playing') room.game.takeover(room.seats.indexOf(seat), true);   // left for good
    fixHost(room);
    checkAbandon(room);
    sendRoom(room);
    if (room.status === 'playing') room.game.flush();
    broadcastLobby();
  }

  function onGameOver(room, game, winner, result) {
    if (rooms.get(room.code) !== room || room.game !== game) return;
    room.status = 'ended';
    room.winner = winner;
    room.result = result || null;
    room.endedTimer = setTimeout(guarded(room, () => deleteRoom(room)), ENDED_TTL_MS);
    sendRoom(room);
    broadcastLobby();   // a public ended room is joinable again
  }

  function handleStart(cid) {
    const conn = conns.get(cid);
    const room = conn.roomCode && rooms.get(conn.roomCode);
    if (!room) { sendInvalid(cid); return; }
    const host = room.seats[room.hostSeat];
    if (!host || host.cid !== cid || !host.connected) {
      sendTo(cid, { t: 'error', code: 'notHost', msg: 'Csak a házigazda indíthatja a meccset.' });
      return;
    }
    if (room.status === 'playing') { sendInvalid(cid); return; }

    // Humans first (waiting order; from 'ended' drop those who left), then bots.
    // Teams: humans by their pick, team 0 on seats 0/2 and team 1 on 1/3, bots in the gaps.
    const humans = room.seats.filter(holdsNext);
    let order = humans.slice();
    if (room.mode === 'teams') {
      const t0 = humans.filter(s => s.team !== 1), t1 = humans.filter(s => s.team === 1);
      if (t0.length > 2 || t1.length > 2) {
        sendTo(cid, { t: 'error', code: 'teamUnbalanced', msg: 'Egy csapatban legfeljebb 2 játékos lehet.' });
        return;
      }
      order = [t0[0], t1[0], t0[1], t1[1]];
    }
    for (const s of room.seats) {
      if (!humans.includes(s) && s.graceTimer) { clearTimeout(s.graceTimer); s.graceTimer = null; }
    }
    const mkBot = b => ({ name: `Bot ${b}`, human: false, isBot: true, connected: false,
                          cid: null, token: null, graceTimer: null });
    let b = 1;
    const seats = [];
    for (let i = 0; i < GAME_SEATS; i++) {
      const s = order[i];
      seats.push(s ? Object.assign(s, { isBot: false }) : mkBot(b++));
    }
    if (room.mode === 'teams') seats.forEach((s, i) => { s.team = i % 2; });   // rematch keeps the teams

    if (room.game) room.game.dispose();
    clearTimeout(room.endedTimer);
    room.endedTimer = null;
    room.seats    = seats;
    room.hostSeat = seats.indexOf(host);
    room.status   = 'playing';
    room.gameId   = Date.now().toString(36) + '-' + (++gameCount);
    room.winner   = null;
    room.result   = null;
    const game = createGame({
      rules, rng, seq: SEQ, seats, turnMs: TURN_MS, botStepMs: BOT_STEP_MS,
      zombieStepMs: ZOMBIE_STEP_MS, zombieHitMs: ZOMBIE_HIT_MS, zombieBeatMaxMs: ZOMBIE_BEAT_MAX_MS, mode: room.mode,
      broadcast: msgFor => {
        for (let i = 0; i < room.seats.length; i++) {
          const s = room.seats[i];
          // During playing: send to all seats (match + spectators).
          // After match ends: only send to match seats (idx < GAME_SEATS) to avoid
          // leaking the finished game's state to newcomers who joined afterwards.
          if (s.cid && s.connected && (room.status === 'playing' || i < GAME_SEATS)) {
            sendTo(s.cid, msgFor(i < GAME_SEATS ? i : -1));   // per recipient (hidden mines)
          }
        }
      },
      onOver: (winner, result) => onGameOver(room, game, winner, result),
      onError: err => { log(err); deleteRoom(room); },
      onRound: () => { if (room.public) broadcastLobby(); }
    });
    room.game = game;
    // Humans still in their waiting-room grace get the in-game grace instead.
    for (const s of humans) if (!s.connected) startGameGrace(room, s);

    sendRoom(room);
    broadcastLobby();
    game.start();
  }

  // Host changes the room mode before a match (waiting, or ended before a rematch).
  function handleMode(cid, obj) {
    const conn = conns.get(cid);
    const room = conn.roomCode && rooms.get(conn.roomCode);
    if (!room || !MODES.includes(obj.mode)) { sendInvalid(cid); return; }
    if (room.status === 'playing') { sendTo(cid, { t: 'error', code: 'running', msg: 'A meccs már elkezdődött.' }); return; }
    const host = room.seats[room.hostSeat];
    if (!host || host.cid !== cid || !host.connected) {
      sendTo(cid, { t: 'error', code: 'notHostMode', msg: 'Csak a házigazda válthat módot.' });
      return;
    }
    if (room.mode === obj.mode) { sendRoom(room); return; }
    room.mode = obj.mode;
    sendRoom(room);
    if (room.public) broadcastLobby();
  }

  // A human picks a team for the next teams match (waiting, or ended before a rematch). No cap here:
  // four humans re-pair with two single moves; the start refuses a team of more than 2 (teamUnbalanced).
  function handleTeam(cid, obj) {
    const conn = conns.get(cid);
    const room = conn.roomCode && rooms.get(conn.roomCode);
    const seat = room && room.seats.find(s => s.cid === cid && s.connected);
    if (!room || room.status === 'playing' || !seat || !holdsNext(seat) || (obj.team !== 0 && obj.team !== 1)) {
      sendInvalid(cid);
      return;
    }
    seat.team = obj.team;
    sendRoom(room);
  }

  function handleIntent(cid, obj) {
    const conn = conns.get(cid);
    const room = conn.roomCode && rooms.get(conn.roomCode);
    const pid  = room && room.status === 'playing'
      ? room.seats.findIndex(s => s.cid === cid && s.connected) : -1;
    if (pid < 0 || pid >= GAME_SEATS || !room.game.intent(pid, obj)) sendInvalid(cid);
  }

  // ---- public API ----

  function open(sendFn) {
    const cid = newCid();
    conns.set(cid, { cid, send: sendFn, token: null, name: null, roomCode: null });
    return cid;
  }

  // An exception while handling one message is logged; if the sender's room
  // has a game, its state may be half-applied, so that room is deleted.
  function message(cid, obj) {
    try { dispatch(cid, obj); }
    catch (err) {
      log(err);
      const conn = conns.get(cid);
      const room = conn && conn.roomCode && rooms.get(conn.roomCode);
      if (room && room.game) deleteRoom(room);
    }
  }

  function dispatch(cid, obj) {
    const conn = conns.get(cid);
    if (!conn) return;
    if (typeof obj !== 'object' || !obj) return;

    const { t } = obj;

    if (t === 'hello') { handleHello(cid, obj); return; }

    // All subsequent messages require hello
    if (!conn.name) {
      sendTo(cid, { t: 'error', code: 'invalid', msg: 'Először küldj hello üzenetet.' });
      return;
    }

    if (t === 'create') { handleCreate(cid, obj); return; }
    if (t === 'join')   { handleJoin(cid, obj);   return; }
    if (t === 'leave')  { handleLeave(cid);        return; }

    if (t === 'start')  { handleStart(cid);        return; }
    if (t === 'mode')   { handleMode(cid, obj);    return; }
    if (t === 'team')   { handleTeam(cid, obj);    return; }
    if (t === 'move' || t === 'shoot' || t === 'end' || t === 'jump' || t === 'mine' || t === 'strike' || t === 'bite') { handleIntent(cid, obj); return; }

    sendInvalid(cid);
  }

  function close(cid) {
    const conn = conns.get(cid);
    if (!conn) return;

    if (conn.roomCode) {
      const room = rooms.get(conn.roomCode);
      if (room) {
        if (room.status === 'waiting') {
          removeFromRoom(cid, room, { disconnect: true });
        } else {
          gameSeatGone(room, cid);
        }
      }
    }

    if (conn.token && tokenToConn.get(conn.token) === cid) {
      tokenToConn.delete(conn.token);
    }
    conns.delete(cid);
  }

  // Tear down all timers — for clean server shutdown (e.g. in tests).
  function dispose() {
    for (const room of rooms.values()) {
      clearTimeout(room.abandonTimer);
      clearTimeout(room.endedTimer);
      for (const s of room.seats) {
        if (s.graceTimer) clearTimeout(s.graceTimer);
      }
      if (room.game) room.game.dispose();
    }
    rooms.clear();
    conns.clear();
    tokenToConn.clear();
  }

  return { open, message, close, dispose, roomCount: () => rooms.size };
}

module.exports = {
  createHub,
  TURN_MS, BOT_STEP_MS, ZOMBIE_STEP_MS, ZOMBIE_HIT_MS, ZOMBIE_BEAT_MAX_MS, GRACE_MS, ENDED_TTL_MS, ABANDON_MS,
  MAX_ROOMS, MAX_MSG_BYTES, RATE, SEQ
};
