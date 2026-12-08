import { useState, useEffect, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, getStoredName, setStoredName, getToken, clearError, createRoom as netCreate, REPLACED_MSG } from './net.js';
import Theme from './Theme.jsx';

const NAME_RE = /^[\p{L}\p{N} _-]{3,16}$/u;

export default function Lobby({ navigate }) {
  const net = useSyncExternalStore(subscribe, getSnapshot);

  // Name state: start from localStorage; editing tracked separately
  const [nameInput, setNameInput] = useState(() => getStoredName());
  const [nameError, setNameError] = useState('');

  // "Új szoba" expanded UI
  const [showCreate, setShowCreate] = useState(false);

  // "Belépés kóddal" code input
  const [codeInput, setCodeInput] = useState('');

  function submitName(e) {
    e && e.preventDefault();
    const trimmed = nameInput.trim();
    if (!NAME_RE.test(trimmed)) {
      setNameError('Érvénytelen név (3–16 karakter: betű, szám, szóköz, _ -).');
      return;
    }
    setNameError('');
    setStoredName(trimmed);
    send({ t: 'hello', token: getToken(), name: trimmed });
  }

  function handleNameKey(e) {
    if (e.key === 'Enter') submitName();
  }

  function createRoom(isPublic) {
    if (!net.me) { submitName(); return; }
    clearError();
    netCreate(isPublic);
    setShowCreate(false);
  }

  function joinByCode(e) {
    e && e.preventDefault();
    const code = codeInput.trim().toUpperCase();
    if (code.length !== 4) return;
    clearError();
    if (!net.me) { submitName(); return; }
    navigate('/r/' + code);
  }

  function joinFromList(code) {
    clearError();
    if (!net.me) { submitName(); return; }
    navigate('/r/' + code);
  }

  // After create, or a reconnect that restored my seat (any status: waiting, playing, ended):
  // the hub sends room state; navigate there (in effect, not during render)
  useEffect(() => {
    if (net.me && net.room && net.room.seats && net.room.seats.some(s => s.you)) {
      navigate('/r/' + net.room.code);
    }
  }, [net.me, net.room, navigate]);

  const displayName = net.me?.name || getStoredName();
  const rooms = net.lobby?.rooms || [];
  const replaced = net.error?.code === 'replaced';
  const serverError = net.error && !['nosuch','full','running','replaced'].includes(net.error.code)
    ? net.error.msg : null;

  return (
    <div className="page">
      <header>
        <h1>DNS-párbaj <small>Többjátékos</small></h1>
        <Theme />
      </header>

      <main className="lobby">
        <section className="lobby-controls">
          {/* Name field */}
          <div className="field-row">
            <label htmlFor="mp-name">Neved:</label>
            <input
              id="mp-name"
              type="text"
              className="name-input"
              value={nameInput}
              maxLength={16}
              placeholder="3–16 karakter"
              onChange={e => setNameInput(e.target.value)}
              onKeyDown={handleNameKey}
              onBlur={submitName}
              aria-describedby={nameError ? 'mp-name-err' : undefined}
            />
            {net.me && (
              <span className="name-confirmed" aria-live="polite">
                ✓ {net.me.name}
              </span>
            )}
          </div>
          {nameError && <p id="mp-name-err" className="field-error" role="alert">{nameError}</p>}
          {serverError && <p className="field-error" role="alert">{serverError}</p>}

          {/* Action buttons */}
          <div className="action-row">
            <div className="create-wrap">
              <button
                className="btn"
                onClick={() => setShowCreate(v => !v)}
                aria-expanded={showCreate}
              >
                + Új szoba
              </button>
              {showCreate && (
                <div className="create-menu" role="menu">
                  <button className="btn btn-sm" role="menuitem" onClick={() => createRoom(true)}>
                    Nyilvános
                  </button>
                  <button className="btn btn-sm btn-secondary" role="menuitem" onClick={() => createRoom(false)}>
                    Privát
                  </button>
                </div>
              )}
            </div>

            <form className="code-form" onSubmit={joinByCode}>
              <label htmlFor="mp-code" className="sr-only">Szoba kódja</label>
              <input
                id="mp-code"
                type="text"
                className="code-input"
                value={codeInput}
                maxLength={4}
                placeholder="Kód"
                onChange={e => setCodeInput(e.target.value.toUpperCase())}
                aria-label="Belépés kóddal"
              />
              <button className="btn" type="submit" disabled={codeInput.trim().length !== 4}>
                Belépés kóddal
              </button>
            </form>

            <a className="btn btn-solo" href="/solo/" onClick={e => { e.preventDefault(); location.href = '/solo/'; }}>
              Egyedül, botok ellen
            </a>
          </div>
        </section>

        {/* Public room list */}
        <section className="lobby-list">
          <h2 className="list-heading">Nyitott szobák</h2>
          {replaced && (
            <p className="notice-msg" role="alert">{REPLACED_MSG}</p>
          )}
          {!net.connected && !replaced && (
            <p className="muted">Kapcsolódás…</p>
          )}
          {net.connected && !net.me && (
            <p className="muted">Add meg a neved, hogy lásd a nyitott szobákat.</p>
          )}
          {net.connected && net.me && rooms.length === 0 && (
            <p className="muted">Nincs nyitott szoba.</p>
          )}
          {rooms.length > 0 && (
            <table className="room-table">
              <thead>
                <tr>
                  <th>Kód</th>
                  <th>Házigazda</th>
                  <th>Játékosok</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rooms.map(r => (
                  <tr key={r.code}>
                    <td className="room-code">{r.code}</td>
                    <td>{r.host}</td>
                    <td>{r.humans}/{r.max} várakozik</td>
                    <td>
                      <button
                        className="btn btn-sm"
                        onClick={() => joinFromList(r.code)}
                      >
                        Belépek
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
