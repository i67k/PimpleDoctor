// Peer-to-peer transport. Browsers talk directly over WebRTC; the free PeerJS
// broker is only used to find each other. One player is the host.
const PREFIX = 'pimpledoctor-v1-';
const ALIVE = 15000;

let lib;
function loadPeer() {
  return lib ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href; s.onload = () => res(window.Peer); s.onerror = () => { lib = null; rej(new NetError('offline')); }; document.head.append(s); });
}
export class NetError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

/** ?peer=9000 points to a broker on this machine, for local testing only. */
function options() { const m = /[?&]peer=(\d{2,5})(&|$)/.exec(location.search); return m ? { host: 'localhost', port: +m[1], path: '/', secure: false, config: { iceServers: [] } } : {}; }

function waitOpen(peer, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new NetError('offline')), ms);
    peer.on('open', () => { clearTimeout(t); res(); });
    peer.on('error', (e) => { clearTimeout(t); rej(new NetError(e.type === 'unavailable-id' ? 'taken' : e.type === 'browser-incompatible' ? 'browser' : 'offline')); });
  });
}

export class Net {
  constructor(h) { this.h = h; this.conns = new Map(); this.closed = false; } // h: {onJoin,onData,onLeave,onHostLost}
  async host(code) {
    const Peer = await loadPeer(); const peer = this.peer = new Peer(PREFIX + code, options());
    try { await waitOpen(peer, 12000); } catch (e) { peer.destroy(); throw e; }
    this.isHost = true;
    peer.on('connection', (c) => {
      c.on('open', () => { this.conns.set(c.peer, c); c.seen = Date.now(); this.h.onJoin?.(c.peer); });
      c.on('data', (d) => { c.seen = Date.now(); if (d && typeof d === 'object' && d.t !== 'ping') this.h.onData?.(c.peer, d); });
      const gone = () => { if (this.conns.get(c.peer) === c) { this.conns.delete(c.peer); if (!this.closed) this.h.onLeave?.(c.peer); } };
      c.on('close', gone); c.on('error', gone); c.kill = () => { gone(); c.close(); };
    });
    // stay reachable for new players if the broker connection drops
    peer.on('disconnected', () => { if (!this.closed) setTimeout(() => { if (!this.closed && !peer.destroyed) try { peer.reconnect(); } catch { /* next try follows */ } }, 2000); });
    this.beat();
  }
  async join(code) {
    const Peer = await loadPeer(); const peer = this.peer = new Peer(options());
    try {
      await waitOpen(peer, 12000);
      await new Promise((res, rej) => {
        const c = this.up = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' }), t = setTimeout(() => rej(new NetError('blocked')), 14000);
        let opened = false; c.on('open', () => { opened = true; clearTimeout(t); c.seen = Date.now(); res(); });
        peer.on('error', (e) => { clearTimeout(t); rej(new NetError(e.type === 'peer-unavailable' ? 'missing' : 'blocked')); });
        c.on('data', (d) => { c.seen = Date.now(); if (d && typeof d === 'object' && d.t !== 'ping') this.h.onData?.('host', d); });
        c.on('close', () => { clearTimeout(t); rej(new NetError('blocked')); if (opened) this.lost(); });
      });
    } catch (e) { this.closed = true; peer.destroy(); throw e; }
    this.beat();
  }
  get id() { return this.peer?.id; }
  beat() {
    this.timer = setInterval(() => {
      const now = Date.now();
      if (this.isHost) for (const c of this.conns.values()) { if (now - c.seen > ALIVE) c.kill(); else this.send(c.peer, { t: 'ping' }); }
      else { if (now - this.up.seen > ALIVE) this.lost(); else this.send('host', { t: 'ping' }); }
    }, 2000);
  }
  lost() { if (this.closed) return; this.close(); this.h.onHostLost?.(); }
  send(to, d) { const c = to === 'host' ? this.up : this.conns.get(to); if (c?.open) try { c.send(d); } catch { /* connection is going away */ } }
  all(d, except) { for (const k of this.conns.keys()) if (k !== except) this.send(k, d); }
  kick(id) { const c = this.conns.get(id); this.conns.delete(id); setTimeout(() => c?.close(), 300); }
  close() { this.closed = true; clearInterval(this.timer); const p = this.peer; setTimeout(() => p?.destroy(), 120); }
}
