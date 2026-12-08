import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, getStoredName, setStoredName, getToken, clearError } from './net.js';
import Theme from './Theme.jsx';
import Game from './Game.jsx';

const NAME_RE = /^[\p{L}\p{N} _-]{3,16}$/u;
const MAX_SEATS = 4;

// Error codes that kick us back to lobby
const ROOM_ERRORS = ['nosuch', 'full', 'running'];

export default function Room({ code, navigate }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);

  // Name prompt state (when arriving without a stored name)
  const [nameInput, setNameInput] = useState(() => getStoredName());
  const [nameError, setNameError] = useState('');

  // Notice shown before redirecting (e.g. room not found)
  const [notice, setNotice] = useState('');

  // Track whether we've sent join for this code in this mount
  const joinSentRef = useRef(false);

  // Handle errors that force us back to lobby
  useEffect(() => {
    if (!net.error) return;
    if (ROOM_ERRORS.includes(net.error.code)) {
      setNotice(net.error.msg);
      const t = setTimeout(() => navigate('/'), 2500);
      return () => clearTimeout(t);
    }
  }, [net.error, navigate]);

  // Send join once we have a confirmed identity and aren't already in this room
  useEffect(() => {
    if (!net.me) return;
    if (joinSentRef.current) return;
    // Check if we're already seated in this room (server restored via hello+token)
    const inRoom = net.room?.code === code && net.room?.seats?.some(s => s.you);
    if (inRoom) return;
    joinSentRef.current = true;
    send({ t: 'join', code });
  }, [net.me, net.room, code]);

  // Reset joinSent if code changes (shouldn't normally happen without unmount)
  useEffect(() => {
    joinSentRef.current = false;
  }, [code]);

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
    send({ t: 'leave' });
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

  // Playing or ended → Game stub
  if (room.status === 'playing' || room.status === 'ended') {
    return (
      <div className="page">
        <header>
          <h1>DNS-párbaj <small>{code}</small></h1>
          <div className="hdr-right">
            <Theme />
            <button className="btn btn-secondary btn-sm" onClick={leaveRoom}>Kilépés</button>
          </div>
        </header>
        <main className="room-game">
          <Game room={room} />
        </main>
      </div>
    );
  }

  // Waiting room
  const myIdx = room.seats.findIndex(s => s.you);
  const isHost = myIdx === room.hostSeat;
  const errorMsg = net.error && !ROOM_ERRORS.includes(net.error.code) ? net.error.msg : null;

  // Build 4-slot display
  const slots = Array.from({ length: MAX_SEATS }, (_, i) => room.seats[i] || null);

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
                      {i === room.hostSeat && <span className="host-tag"> ★</span>}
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
