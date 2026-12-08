import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, getStoredName, setStoredName, getToken, clearError, leaveRoom as netLeave, joinRoom, REPLACED_MSG } from './net.js';
import Theme from './Theme.jsx';
import Game from './Game.jsx';

const NAME_RE = /^[\p{L}\p{N} _-]{3,16}$/u;
const MAX_SEATS = 4;
const ROOM_GONE_MSG = 'A szoba megszűnt.';

// Error codes that kick us back to lobby
const ROOM_ERRORS = ['nosuch', 'full', 'running'];

export default function Room({ code, navigate }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);

  // Name prompt state (when arriving without a stored name)
  const [nameInput, setNameInput] = useState(() => getStoredName());
  const [nameError, setNameError] = useState('');

  // Notice shown before redirecting (e.g. room not found)
  const [notice, setNotice] = useState('');

  // Join is sent at most once per visit of /r/CODE (this mount + code).
  const joinSentRef = useRef(false);
  // Once seated here: the lobby object seen while seated. A newer `lobby`
  // with no room means the server no longer has us in this room.
  const seatedRef = useRef(false);
  const lobbyRef = useRef(null);

  // Errors that force us back to lobby
  useEffect(() => {
    if (net.error && ROOM_ERRORS.includes(net.error.code)) setNotice(net.error.msg);
  }, [net.error]);

  // A notice always ends on the main page
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => navigate('/'), 2500);
    return () => clearTimeout(t);
  }, [notice, navigate]);

  // New code (shouldn't normally happen without unmount): a fresh visit
  useEffect(() => {
    joinSentRef.current = false;
    seatedRef.current = false;
  }, [code]);

  // Join once we have a confirmed identity; notice when our room disappears
  // (ended room expired, waiting seat freed during a long disconnect, server
  // restart): the server then answers with `lobby` instead of `room`.
  useEffect(() => {
    if (!net.me) {
      // Disconnected before the join was answered: the reconnect may retry it.
      if (!seatedRef.current) joinSentRef.current = false;
      return;
    }
    const inRoom = net.room?.code === code && net.room?.seats?.some(s => s.you);
    if (inRoom) {
      seatedRef.current = true;
      lobbyRef.current = net.lobby;
      return;
    }
    if (seatedRef.current) {
      if (!net.room && net.lobby && net.lobby !== lobbyRef.current) setNotice(ROOM_GONE_MSG);
      return;
    }
    if (joinSentRef.current) return;
    joinSentRef.current = true;
    joinRoom(code);
  }, [net.me, net.room, net.lobby, code]);

  function submitName(e) {
    e && e.preventDefault();
    const trimmed = nameInput.trim();
    if (!NAME_RE.test(trimmed)) {
      setNameError('Érvénytelen név (3–16 karakter: betű, szám, szóköz, _ -).');
      return;
    }
    setNameError('');
    setStoredName(trimmed);
    clearError();
    send({ t: 'hello', token: getToken(), name: trimmed });
  }

  function leaveRoom() {
    netLeave();
    navigate('/');
  }

  function copyLink() {
    const url = `${location.origin}/r/${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
  }

  function startGame() {
    clearError();
    send({ t: 'start' });
  }

  // Another tab took over this player: the connection is gone for good
  if (net.error?.code === 'replaced') {
    return (
      <div className="page">
        <header>
          <h1>DNS-párbaj</h1>
          <Theme />
        </header>
        <main className="room-notice">
          <p className="notice-msg" role="alert">{REPLACED_MSG}</p>
          <p className="muted">Ha itt folytatnád, töltsd újra az oldalt.</p>
        </main>
      </div>
    );
  }

  // Show notice + loading when redirecting
  if (notice) {
    return (
      <div className="page">
        <header>
          <h1>DNS-párbaj</h1>
          <Theme />
        </header>
        <main className="room-notice">
          <p className="notice-msg" role="alert">{notice}</p>
          <p className="muted">Visszairányítás a főoldalra…</p>
        </main>
      </div>
    );
  }

  // No name yet — ask for it before joining
  const hasName = !!getStoredName() || !!net.me;
  if (!hasName) {
    return (
      <div className="page">
        <header>
          <h1>DNS-párbaj</h1>
          <Theme />
        </header>
        <main className="room-name-prompt">
          <div className="panel">
            <h2>Add meg a neved a belépéshez</h2>
            <form onSubmit={submitName}>
              <label htmlFor="room-name">Neved:</label>
              <input
                id="room-name"
                type="text"
                className="name-input"
                value={nameInput}
                maxLength={16}
                placeholder="3–16 karakter"
                autoFocus
                onChange={e => setNameInput(e.target.value)}
                aria-describedby={nameError ? 'room-name-err' : undefined}
              />
              {nameError && (
                <p id="room-name-err" className="field-error" role="alert">{nameError}</p>
              )}
              <button className="btn" type="submit">Belépés</button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  // Waiting for server / in transit
  const room = net.room?.code === code ? net.room : null;

  if (!room) {
    return (
      <div className="page">
        <header>
          <h1>DNS-párbaj</h1>
          <Theme />
        </header>
        <main className="room-loading">
          <p className="muted">
            {net.connected ? `Belépés a szobába: ${code}…` : 'Kapcsolódás…'}
          </p>
        </main>
      </div>
    );
  }

  // Playing, or ended for a player of that match → game screen (owns its
  // header: rules, theme, leave). Seats 0–3 are the match seats; in an ended
  // room a newcomer sits at index ≥ 4 and gets the waiting view instead.
  const myIdx = room.seats.findIndex(s => s.you);
  const ended = room.status === 'ended';
  if (room.status === 'playing' || (ended && myIdx >= 0 && myIdx < MAX_SEATS)) {
    return <Game room={room} code={code} onLeave={leaveRoom} />;
  }

  // Waiting room (also: newcomer in an ended room — shows who plays next)
  const hostSeat = room.seats[room.hostSeat];
  const isHost = !!hostSeat?.you;
  const errorMsg = net.error && !ROOM_ERRORS.includes(net.error.code) ? net.error.msg : null;

  // Build 4-slot display
  const nextSeats = ended ? room.seats.filter(s => s.next) : room.seats;
  const slots = Array.from({ length: MAX_SEATS }, (_, i) => nextSeats[i] || null);

  return (
    <div className="page">
      <header>
        <h1>DNS-párbaj <small>{code}</small></h1>
        <div className="hdr-right">
          <Theme />
          <button className="btn btn-secondary btn-sm" onClick={leaveRoom}>Kilépés</button>
        </div>
      </header>

      <main className="room-waiting">
        <div className="panel waiting-panel">
          <div className="waiting-meta">
            <span className={`room-vis ${room.public ? 'public' : 'private'}`}>
              {room.public ? 'Nyilvános' : 'Privát'}
            </span>
            <button className="btn btn-sm btn-secondary" onClick={copyLink}>
              Link másolása
            </button>
          </div>

          {ended && <p className="muted">Az előző meccs véget ért — a házigazda indíthat újat.</p>}
          {errorMsg && <p className="field-error" role="alert">{errorMsg}</p>}

          <ul className="seat-list" aria-label="Helyek">
            {slots.map((seat, i) => (
              <li key={i} className={`seat ${seat ? 'occupied' : 'empty'} ${seat?.you ? 'you' : ''} ${!seat?.connected && seat ? 'disconnected' : ''}`}>
                {seat ? (
                  <>
                    <span className="seat-num">{i + 1}</span>
                    <span className="seat-name">
                      {seat.name}
                      {seat.you && <span className="you-tag"> (te)</span>}
                      {seat === hostSeat && <span className="host-tag"> ★</span>}
                    </span>
                    {!seat.connected && <span className="seat-status muted">kapcsolódik…</span>}
                  </>
                ) : (
                  <>
                    <span className="seat-num">{i + 1}</span>
                    <span className="seat-name muted">Üres hely</span>
                  </>
                )}
              </li>
            ))}
          </ul>

          <div className="waiting-actions">
            {isHost && (
              <button className="btn btn-primary" onClick={startGame}>
                Indítás
              </button>
            )}
            {!isHost && (
              <p className="muted waiting-hint">Várakozás a házigazdára…</p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
