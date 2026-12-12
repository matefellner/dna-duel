import { useState, useEffect, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, getStoredName, setStoredName, getToken, clearError, createRoom as netCreate, MODES } from './net.js';
import Theme, { LangSwitch, Title, ModeBadge, ModeSwitch } from './Theme.jsx';
import { useLang } from './i18n.js';
import Demo from './Demo.jsx';

const NAME_RE = /^[\p{L}\p{N} _-]{3,16}$/u;
const MODE_KEY = 'dnaMp.mode';   // last mode picked for a new room

function errorMsg(code, t) {
  const key = 'error_' + code;
  const msg = t(key);
  return msg === key ? t('error_unknown') : msg;
}

export default function Lobby({ navigate }) {
  const [, , t] = useLang();
  const net = useSyncExternalStore(subscribe, getSnapshot);

  const [nameInput, setNameInput] = useState(() => getStoredName());
  const [nameError, setNameError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [mode, setMode] = useState(() => { try { const m = localStorage.getItem(MODE_KEY); return MODES.includes(m) ? m : 'versus'; } catch { return 'versus'; } });
  function pickMode(m) { setMode(m); try { localStorage.setItem(MODE_KEY, m); } catch {} }

  function submitName(e) {
    e && e.preventDefault();
    const trimmed = nameInput.trim();
    if (!NAME_RE.test(trimmed)) {
      setNameError(t('name_error'));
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
    netCreate(isPublic, mode);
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

  useEffect(() => {
    if (net.me && net.room && net.room.seats && net.room.seats.some(s => s.you)) {
      navigate('/r/' + net.room.code);
    }
  }, [net.me, net.room, navigate]);

  const rooms = net.lobby?.rooms || [];
  const active = net.lobby?.active || [];
  const replaced = net.error?.code === 'replaced';
  const serverError = net.error && !['nosuch', 'full', 'running', 'replaced'].includes(net.error.code)
    ? errorMsg(net.error.code, t) : null;

  return (
    <div className="page">
      <header>
        <Title sub={t('mp_subtitle')} />
        <div className="hdr-right">
          <LangSwitch />
          <Theme />
        </div>
      </header>

      <main className="lobby">
        <div className="lobby-top">
          <Demo />
          <section className="lobby-controls">
          <div className="field-row">
            <label htmlFor="mp-name">{t('lbl_name')}</label>
            <input
              id="mp-name"
              type="text"
              className="name-input"
              value={nameInput}
              maxLength={16}
              placeholder={t('name_placeholder')}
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

          <div className="action-row">
            <div className="create-wrap">
              <button
                className="btn"
                onClick={() => setShowCreate(v => !v)}
                aria-expanded={showCreate}
              >
                {t('btn_new_room')}
              </button>
              {showCreate && (
                <div className="create-menu" role="menu">
                  <ModeSwitch mode={mode} onPick={pickMode} inMenu />
                  <button className="btn btn-sm" role="menuitem" onClick={() => createRoom(true)}>
                    {t('btn_public')}
                  </button>
                  <button className="btn btn-sm btn-secondary" role="menuitem" onClick={() => createRoom(false)}>
                    {t('btn_private')}
                  </button>
                </div>
              )}
            </div>

            <form className="code-form" onSubmit={joinByCode}>
              <label htmlFor="mp-code" className="sr-only">{t('code_label')}</label>
              <input
                id="mp-code"
                type="text"
                className="code-input"
                value={codeInput}
                maxLength={4}
                placeholder={t('code_placeholder')}
                onChange={e => setCodeInput(e.target.value.toUpperCase())}
              />
              <button className="btn" type="submit" disabled={codeInput.trim().length !== 4}>
                {t('btn_join_code')}
              </button>
            </form>

            <a className="btn btn-solo" href="/solo/" onClick={e => { e.preventDefault(); location.href = '/solo/'; }}>
              {t('btn_solo')}
            </a>
          </div>
        </section>
        </div>{/* lobby-top */}

        <section className="lobby-list">
          <h2 className="list-heading">{t('rooms_heading')}</h2>
          {replaced && (
            <p className="notice-msg" role="alert">{t('replaced_msg')}</p>
          )}
          {!net.connected && !replaced && (
            <p className="muted">{t('connecting')}</p>
          )}
          {net.connected && !net.me && (
            <p className="muted">{t('give_name_to_see_rooms')}</p>
          )}
          {net.connected && net.me && rooms.length === 0 && (
            <p className="muted">{t('no_rooms')}</p>
          )}
          {rooms.length > 0 && (
            <table className="room-table">
              <thead>
                <tr>
                  <th>{t('col_code')}</th>
                  <th>{t('col_host')}</th>
                  <th>{t('col_players')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rooms.map(r => (
                  <tr key={r.code}>
                    <td className="room-code">{r.code}<ModeBadge mode={r.mode} /></td>
                    <td>{r.host}</td>
                    <td>{t('room_waiting_count', { n: r.humans, max: r.max })}</td>
                    <td>
                      <button
                        className="btn btn-sm"
                        onClick={() => joinFromList(r.code)}
                      >
                        {t('btn_join')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {active.length > 0 && (
          <section className="lobby-list">
            <h2 className="list-heading">{t('active_heading')}</h2>
            <table className="room-table">
              <thead>
                <tr>
                  <th>{t('col_code')}</th>
                  <th>{t('col_host')}</th>
                  <th>{t('col_players')}</th>
                  <th>{t('col_round')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {active.map(r => (
                  <tr key={r.code}>
                    <td className="room-code">{r.code}<ModeBadge mode={r.mode} /></td>
                    <td>{r.host}</td>
                    <td>{t('active_players', { humans: r.humans, bots: r.bots })}</td>
                    <td>{r.round}</td>
                    <td>
                      {r.open && (
                        <button
                          className="btn btn-sm"
                          onClick={() => joinFromList(r.code)}
                        >
                          {t('btn_watch')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
