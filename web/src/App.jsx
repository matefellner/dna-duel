import { useState, useEffect } from 'react';
import Lobby from './Lobby.jsx';
import Room from './Room.jsx';

function getPath() {
  return location.pathname;
}

export default function App() {
  const [path, setPath] = useState(getPath);

  useEffect(() => {
    const onPop = () => setPath(getPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigate(p) {
    history.pushState(null, '', p);
    setPath(p);
  }

  const m = path.match(/^\/r\/([A-Za-z0-9]{4})$/);
  if (m) {
    return <Room code={m[1].toUpperCase()} navigate={navigate} />;
  }

  return <Lobby navigate={navigate} />;
}
