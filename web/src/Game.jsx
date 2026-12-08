// Game.jsx — stub; Task 6 replaces this with the full game board
export default function Game({ room }) {
  const winner = room?.winner;
  return (
    <div className="game-stub">
      {room?.status === 'ended'
        ? <p>Meccs vége. {winner != null ? `Győztes: ${room.seats[winner]?.name}` : 'Döntetlen'}</p>
        : <p>A meccs folyamatban van…</p>
      }
    </div>
  );
}
