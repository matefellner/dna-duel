import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { subscribe, getSnapshot, send, getStoredName, setStoredName, getToken, clearError, leaveRoom as netLeave, joinRoom, setRoomMode, setTeam } from './net.js';
import Theme, { LangSwitch, Title, ModeBadge, ModeSwitch, modeDesc } from './Theme.jsx';
import Game from './Game.jsx';
import { useLang } from './i18n.js';
import { isCoopResult, isTeamsResult, isInfectionResult, teamOutcome, teamGroups, infectionOutcome } from './teams.mjs';
import { isRelayResult, relayOutcome } from './relay.mjs';
import { isBossResult, bossOutcome } from './boss.mjs';

const NAME_RE = /^[\p{L}\p{N} _-]{3,16}$/u;
const MAX_SEATS = 4;

// Error codes that kick us back to lobby
const ROOM_ERRORS = ['nosuch', 'full', 'running'];

function errorMsg(code, t) {
  const key = 'error_' + code;
  const msg = t(key);
  return msg === key ? t('error_unknown') : msg;
}

export default function Room({ code, navigate }) {
  const [, , t] = useLang();
  const net = useSyncExternalStore(subscribe, getSnapshot);

  const [nameInput, setNameInput] = useState(() => getStoredName());
  const [nameError, setNameError] = useState('');
  const [notice, setNotice] = useState('');

  const joinSentRef = useRef(false);
  const seatedRef = useRef(false);
  const lobbyRef = useRef(null);

  useEffect(() => {
    if (net.error && ROOM_ERRORS.includes(net.error.code)) setNotice(errorMsg(net.error.code, t));
  }, [net.error, t]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => navigate('/'), 2500);
    return () => clearTimeout(timer);
  }, [notice, navigate]);

  useEffect(() => {
    joinSentRef.current = false;
    seatedRef.current = false;
  }, [code]);

  useEffect(() => {
    if (!net.me) {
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
      if (!net.room && net.lobby && net.lobby !== lobbyRef.current) setNotice(t('room_gone'));
      return;
    }
    if (joinSentRef.current) return;
    joinSentRef.current = true;
    joinRoom(code);
  }, [net.me, net.room, net.lobby, code, t]);

  function submitName(e) {
    e && e.preventDefault();
    const trimmed = nameInput.trim();
    if (!NAME_RE.test(trimmed)) {
      setNameError(t('name_error'));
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

  if (net.error?.code === 'replaced') {
    return (
      <div className="page">
        <header>
          <Title />
          <div className="hdr-right"><LangSwitch /><Theme /></div>
        </header>
        <main className="room-notice">
          <p className="notice-msg" role="alert">{t('replaced_msg')}</p>
          <p className="muted">{t('replaced_reload')}</p>
        </main>
      </div>
    );
  }

  if (notice) {
    return (
      <div className="page">
        <header>
          <Title />
          <div className="hdr-right"><LangSwitch /><Theme /></div>
        </header>
        <main className="room-notice">
          <p className="notice-msg" role="alert">{notice}</p>
          <p className="muted">{t('notice_redirect')}</p>
        </main>
      </div>
    );
  }

  const hasName = !!getStoredName() || !!net.me;
  if (!hasName) {
    return (
      <div className="page">
        <header>
          <Title />
          <div className="hdr-right"><LangSwitch /><Theme /></div>
        </header>
        <main className="room-name-prompt">
          <div className="panel">
            <h2>{t('name_prompt_title')}</h2>
            <form onSubmit={submitName}>
              <label htmlFor="room-name">{t('lbl_name')}</label>
              <input
                id="room-name"
                type="text"
                className="name-input"
                value={nameInput}
                maxLength={16}
                placeholder={t('name_placeholder')}
                autoFocus
                onChange={e => setNameInput(e.target.value)}
                aria-describedby={nameError ? 'room-name-err' : undefined}
              />
              {nameError && (
                <p id="room-name-err" className="field-error" role="alert">{nameError}</p>
              )}
              <button className="btn" type="submit">{t('btn_enter')}</button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const room = net.room?.code === code ? net.room : null;

  if (!room) {
    return (
      <div className="page">
        <header>
          <Title />
          <div className="hdr-right"><LangSwitch /><Theme /></div>
        </header>
        <main className="room-loading">
          <p className="muted">
            {net.connected ? t('room_loading', { code }) : t('connecting')}
          </p>
        </main>
      </div>
    );
  }

  const myIdx = room.seats.findIndex(s => s.you);
  const ended = room.status === 'ended';
  // Show Game view when: playing (any seat), or ended as a match player (idx < MAX_SEATS).
  // Spectators (myIdx >= MAX_SEATS) also see the Game view while playing.
  if (room.status === 'playing' || (ended && myIdx >= 0 && myIdx < MAX_SEATS)) {
    return <Game room={room} code={code} onLeave={leaveRoom} />;
  }

  const hostSeat = room.seats[room.hostSeat];
  const isHost = !!hostSeat?.you;
  const errMsg = net.error && !ROOM_ERRORS.includes(net.error.code) ? errorMsg(net.error.code, t) : null;

  const nextSeats = ended ? room.seats.filter(s => s.next) : room.seats;
  const slots = Array.from({ length: MAX_SEATS }, (_, i) => nextSeats[i] || null);
  const teams = room.mode === 'teams';
  const mySeat = nextSeats.find(x => x.you) || null;   // holds a seat for the next match: may pick a team
  // One seat row. Teams: the number is the match seat the player will get (team 0 → 1, 3; team 1 → 2, 4;
  // only while the group is not over-full), an empty slot is a bot.
  function seatItem(seat, idx, teamSlot) {
    const num = teamSlot && idx >= MAX_SEATS ? '' : idx + 1;
    return (
      <li key={idx} className={`seat ${seat ? 'occupied' : teamSlot ? 'empty bot' : 'empty'} ${seat?.you ? 'you' : ''} ${!seat?.connected && seat ? 'disconnected' : ''}`}>
        <span className="seat-num">{num}</span>
        {seat ? (
          <>
            <span className="seat-name">
              {seat.name}
              {seat.you && <span className="you-tag">{t('you_tag')}</span>}
              {seat === hostSeat && <span className="host-tag"> ★</span>}
            </span>
            {!seat.connected && <span className="seat-status muted">{t('reconnecting_tag')}</span>}
          </>
        ) : (
          <span className="seat-name muted">{teamSlot ? t('team_slot_bot') : t('seat_empty')}</span>
        )}
      </li>
    );
  }

  return (
    <div className="page">
      <header>
        <Title sub={<>{code}<ModeBadge mode={room.mode} /></>} />
        <div className="hdr-right">
          <LangSwitch />
          <Theme />
          <button className="btn btn-secondary btn-sm" onClick={leaveRoom}>{t('btn_leave')}</button>
        </div>
      </header>

      <main className="room-waiting">
        <div className="panel waiting-panel">
          <div className="waiting-meta">
            <span className={`room-vis ${room.public ? 'public' : 'private'}`}>
              {room.public ? t('room_public') : t('room_private')}
            </span>
            <button className="btn btn-sm btn-secondary" onClick={copyLink}>
              {t('btn_copy_link')}
            </button>
          </div>

          <div className="mode-row">
            {isHost
              ? <ModeSwitch mode={room.mode} onPick={m => { clearError(); setRoomMode(m); }} />
              : <ModeBadge mode={room.mode} />}
            <span className="muted mode-desc">{modeDesc(t, room.mode)}</span>
          </div>

          {ended && (() => {
            const w = room.winner;
            const res = room.result;
            // the result's own mode decides (the host may already have switched the next match's mode)
            const to = isTeamsResult(res) ? teamOutcome(res, myIdx < MAX_SEATS ? myIdx : -1) : null;
            const io = isInfectionResult(res) ? infectionOutcome(res, myIdx < MAX_SEATS ? myIdx : -1) : null;
            const ro = isRelayResult(res) ? relayOutcome(res) : null;
            const bo = isBossResult(res) ? bossOutcome(res) : null;   // Polymerase: a co-op result with boss + round
            const winnerLine = bo
              ? t(bo.key, { n: bo.n })
              : ro
              ? (ro.winner === null ? t(ro.key, { n: ro.n })
                : (ro.winner === myIdx ? t('end_you_win') : t('end_other_win', { name: room.seats[ro.winner]?.name || String(ro.winner + 1) }))
                  + ' · ' + t(ro.key, { n: ro.n }))
              : io
              ? t(io.key, { n: io.n }) + (io.you ? ' · ' + t(io.you) : '')
              : to
              ? t(to.key, { n: to.n })
              : isCoopResult(res)
              ? t('coop_end_title', { n: res.rounds })
              : w === null || w === undefined
              ? t('end_bots_win')
              : t('end_other_win', { name: room.seats[w]?.name || String(w + 1) });
            return <p className="muted">{winnerLine} · {t('room_ended_hint')}</p>;
          })()}
          {errMsg && <p className="field-error" role="alert">{errMsg}</p>}

          {teams ? (
            <div className="team-groups">
              {teamGroups(nextSeats).map(g => (
                <section key={g.team} className={'team-group t' + g.team + (g.mine ? ' mine' : '') + (g.over ? ' over' : '')}
                  aria-label={t(g.team ? 'team_2' : 'team_1')}>
                  <div className="team-head">
                    <span className="team-name">{t(g.team ? 'team_2' : 'team_1')}</span>
                    {g.mine && <span className="team-mine">· {t('team_yours')}</span>}
                    {g.over && <span className="team-over">· {t('team_overfull')}</span>}
                    {mySeat && !g.mine && (
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => { clearError(); setTeam(g.team); }}>
                        {t('team_switch')}
                      </button>
                    )}
                  </div>
                  <ul className="seat-list">
                    {g.seats.map((seat, i) => seatItem(seat, g.team + 2 * i, true))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <ul className="seat-list" aria-label={t('col_players')}>
              {slots.map((seat, i) => seatItem(seat, i, false))}
            </ul>
          )}

          <div className="waiting-actions">
            {isHost && (
              <button className="btn btn-primary" onClick={startGame}>
                {t('btn_start')}
              </button>
            )}
            {!isHost && (
              <p className="muted waiting-hint">{t('waiting_for_host')}</p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
