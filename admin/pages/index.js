import { useEffect, useState } from 'react';
import axios from 'axios';
import io from 'socket.io-client';

export default function Admin() {
  const [tracks, setTracks] = useState([]);
  const [top, setTop] = useState([]);
  const [now, setNow] = useState({});
  const [listeners, setListeners] = useState(0);

  useEffect(() => {
	const socket = io(`${process.env.PUBLIC_PROTO}://${process.env.PUBLIC_HOST}:${process.env.API_PORT}`);
    socket.on('now', setNow);
    socket.on('listeners', setListeners);
    loadData();
    return () => socket.disconnect();
  }, []);

  const loadData = async () => {
    const [t, tp] = await Promise.all([
      axios.get(`${process.env.PUBLIC_PROTO}://${process.env.PUBLIC_HOST}:${process.env.API_PORT}/tracks`),
      axios.get(`${process.env.PUBLIC_PROTO}://${process.env.PUBLIC_HOST}:${process.env.API_PORT}/top?days=7`)
    ]);
    setTracks(t.data); setTop(tp.data);
  };
  const scan = () => axios.post(`${process.env.PUBLIC_PROTO}://${process.env.PUBLIC_HOST}:${process.env.API_PORT}/scan`).then(() => alert('Scan started'));

  return (
    <div style={{ fontFamily: 'Arial', margin: 40 }}>
      <h1>Radio Admin</h1>
      <button onClick={scan}>Scan Music</button>
      <h2>Now Playing</h2>
      <p>{now.artist} – {now.title} ({listeners} listeners)</p>
      <h2>Top 7 days</h2>
      <ul>{top.map(t => <li key={t.id}>{t.artist} – {t.title} ({t.plays})</li>)}</ul>
      <h2>All Tracks</h2>
      <table cellPadding={6}>
        <thead><tr><th>Artist</th><th>Title</th><th>Genre</th><th>BPM</th></tr></thead>
        <tbody>{tracks.map(t => <tr key={t.id}><td>{t.artist}</td><td>{t.title}</td><td>{t.genre}</td><td>{Math.round(t.bpm)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
