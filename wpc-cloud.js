/* WPC Live online: server.py's job, done in the browser, with Firebase (Realtime Database) as the shared store.

   On GitHub Pages (or any page opened once with ?cloud=1) this file answers the pages' requests to /setup,
   /state, /api/... and their live feeds (/events, /stinger-events) itself, so names.html, ref.html,
   scoreboard.html, stinger.html and design.html work unchanged. Served by server.py (localhost / the LAN) it
   does nothing and the pages talk to server.py as before.

   Password: everything is kept under e/<sha256 of the password>; the database rules only allow paths that are
   listed in /keys (which nobody can read), so a wrong password sees and changes nothing. A page asks for the
   password once and remembers it; OBS links carry it as ?k=... */
(() => {
  const qs = new URLSearchParams(location.search);
  if (qs.get('cloud') === '1') localStorage.setItem('wpcCloud', '1');
  if (qs.get('cloud') === '0') localStorage.removeItem('wpcCloud');
  const on = location.hostname.endsWith('.github.io') || /(^|\.)drillyard\.live$/.test(location.hostname) ||
    localStorage.getItem('wpcCloud') === '1';
  if (!on) return;
  window.WPC_CLOUD = true;

  const FIREBASE = {
    apiKey: 'AIzaSyAmdAY1wEcm-SlNyjDEYHQgtDk5NslJC3I',
    authDomain: 'wpc-live-2c26ee.firebaseapp.com',
    databaseURL: 'https://wpc-live-2c26ee-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'wpc-live-2c26ee',
    appId: '1:362380241372:web:b406f2c41bf970cebcc719',
  };
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const KEYSTORE = 'wpcLivePassword';

  // ---------- the match, exactly as server.py keeps it ----------
  const LOOK_KEYS = ['pos', 'x', 'y', 'scale', 'art', 'titleSize', 'titleX', 'titleY', 'divSize', 'divX', 'divY', 'logoSize',
    'titleColor', 'divColor', 'roundColor', 'dotSize', 'dotX', 'scoreX', 'nameGap', 'radius',
    'margin', 'cardA', 'cardB', 'textA', 'textB', 'style', 'layout', 'smallU', 'titleEnd', 'leftLayout', 'leftFill', 'gridL', 'splitA', 'splitB', 'splitGold', 'splitTitle'];
  const SCORE_KEYS = ['games', 'current_score1', 'current_score2', 'serving_team', 'server_number', 'first_server_team',
    'server_anchor', 'receiver_anchor', 'current_server', 'status', 'flipped'];
  const blankSetup = () => ({ division: '', round: '', team1: ['', ''], team2: ['', ''], best_of: 1, play_to: 11,
    switch_ends: true, stinger_on_game: true });
  const blankLive = () => ({ scoring: null, history: [] });
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const fill = (base, o) => Object.fromEntries(Object.keys(base).map((k) => [k, o && k in o ? o[k] : base[k]]));

  function parseState(text) {
    let s = {};
    try { s = JSON.parse(text || '{}') || {}; } catch { s = {}; }
    return { setup: fill(blankSetup(), s.setup), match_id: s.match_id || 1, live: fill(blankLive(), s.live),
      visible: s.visible !== false };
  }

  let S = parseState(null);      // the match (e/<k>/m)
  let LOOK = {};                 // the board's look: the preset, then what the design page changed (e/<k>/look)
  let TITLE = ['World Pickleball', ''];

  const names = (side) => S.setup['team' + side].map((n) => (n || '').trim()).filter(Boolean);
  const teamName = (side) => names(side).join(' / ') || (side === 1 ? 'Team A' : 'Team B');

  const refMatch = () => ({
    match_id: S.match_id,
    division: S.setup.division, round: S.setup.round, best_of: S.setup.best_of, play_to: S.setup.play_to,
    switch_ends: S.setup.switch_ends,
    team1: names(1), team2: names(2),
    scoring: S.live.scoring,
    undo_steps: Math.max(0, S.live.history.length - 1),
  });

  function answerRef(method, route, body) {        // -> [status, data, gameOver]
    const live = S.live;
    if (method === 'GET' && route === 'match') return [200, refMatch(), false];
    if (method !== 'POST' || !['scoring', 'undo'].includes(route)) return [404, { detail: 'Not here' }, false];
    if (body.match_id !== S.match_id) return [409, { detail: 'A new match was started on the names page. Reload.' }, false];
    if (route === 'scoring') {
      const before = ((live.scoring || {}).games || []).length;
      live.scoring = Object.fromEntries(SCORE_KEYS.map((k) => [k, body[k] === undefined ? null : body[k]]));
      if (body.fresh) live.history = [];
      live.history.push(copy(live.scoring));
      return [200, refMatch(), (live.scoring.games || []).length > before];
    }
    if (live.history.length < 2) return [400, { detail: 'Nothing left to undo' }, false];
    live.history.pop();
    live.scoring = copy(live.history[live.history.length - 1]);
    return [200, refMatch(), false];
  }

  function pointTags(sc) {
    if (!sc) return ['', ''];
    const st = S.setup, games = sc.games || [];
    const won = [games.filter((g) => g[0] > g[1]).length, games.filter((g) => g[1] > g[0]).length];
    const need = Math.floor(st.best_of / 2) + 1;
    if (sc.status === 'FINISHED') return [won[0] > won[1] ? 'WINNER' : '', won[1] > won[0] ? 'WINNER' : ''];
    const pts = [sc.current_score1 || 0, sc.current_score2 || 0], tags = ['', ''];
    for (const i of [0, 1]) {
      const mine = pts[i], theirs = pts[1 - i];
      if (mine + 1 >= st.play_to && mine + 1 > theirs) {
        if (mine === theirs && sc.serving_team !== i + 1) continue;
        tags[i] = won[i] + 1 >= need ? 'MATCH POINT' : 'GAME POINT';
      }
    }
    return tags;
  }

  function matchInfo(sc) {
    const st = S.setup;
    if ((sc || {}).status === 'FINISHED') return 'FINAL';
    if (st.best_of === 1) return `TO ${st.play_to}`;
    const n = ((sc || {}).games || []).length + 1;
    return `GAME ${Math.min(n, st.best_of)} OF ${st.best_of}`;
  }

  function boardState() {
    const st = S.setup, sc = S.live.scoring, o = sc || {}, tags = pointTags(sc);
    const games = o.games || [];
    return {
      ...LOOK,
      teams: [{ name: teamName(1), score: o.current_score1 || 0, tag: tags[0] },
              { name: teamName(2), score: o.current_score2 || 0, tag: tags[1] }],
      serving: (o.serving_team || 1) - 1,
      server: o.server_number || 1,
      games: o.status === 'FINISHED' ? games.slice(0, -1) : games,
      division: st.division, round: st.round,
      info: matchInfo(sc), title: TITLE, visible: S.visible,
    };
  }

  function setupAnswer() {
    const sc = S.live.scoring || {};
    return { ...S.setup, match_id: S.match_id, visible: S.visible, status: sc.status || 'NOT_STARTED',
      games: sc.games || [], score: [sc.current_score1 || 0, sc.current_score2 || 0] };
  }

  function applySetup(body) {
    const st = S.setup;
    for (const k of ['division', 'round']) if (k in body) st[k] = String(body[k]).slice(0, 80);
    for (const k of ['team1', 'team2']) if (k in body) {
      const t = (body[k] || []).map((n) => String(n).slice(0, 40)).slice(0, 2);
      st[k] = t.length ? t : [''];
    }
    if ('best_of' in body && [1, 3, 5].includes(+body.best_of)) st.best_of = +body.best_of;
    if ('play_to' in body && [7, 9, 11, 15, 21].includes(+body.play_to)) st.play_to = +body.play_to;
    for (const k of ['stinger_on_game', 'switch_ends']) if (k in body) st[k] = !!body[k];
    if (body.new_match) { S.match_id += 1; S.live = blankLive(); }
  }

  // ---------- password ----------
  async function sha(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wpc-live:' + text));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  }

  function askPassword(message, tried) {
    return new Promise((resolve) => {
      const show = () => {
        const box = document.createElement('div');
        box.id = 'wpc-login';
        box.innerHTML = `<form style="background:#16251b;color:#fff;padding:28px 26px;border-radius:16px;width:min(340px,86vw);
            font:16px system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)">
          <div style="font-weight:700;font-size:20px;margin-bottom:6px">WPC Live</div>
          <div style="opacity:.75;margin-bottom:16px">${message || 'Enter the password'}</div>
          <input type="password" autocomplete="current-password" style="width:100%;box-sizing:border-box;font-size:18px;
            padding:12px;border-radius:10px;border:1px solid #4a6b55;background:#0d1811;color:#fff">
          <button style="margin-top:14px;width:100%;font-size:17px;font-weight:700;padding:12px;border:0;border-radius:10px;
            background:#33a04c;color:#fff">Open</button></form>`;
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.78)';
        let done = false;
        const finish = (v) => { if (done) return; done = true; clearInterval(t); box.remove(); removeEventListener('storage', onStore); resolve(v); };
        box.querySelector('form').onsubmit = (e) => {
          e.preventDefault();
          const v = box.querySelector('input').value.trim();
          if (v) finish(v);
        };
        // signed in on another page or frame of this site (the names page around its preview): use that
        const onStore = (e) => { if (e.key === KEYSTORE && e.newValue) finish(e.newValue); };
        addEventListener('storage', onStore);
        const t = setInterval(() => { const v = localStorage.getItem(KEYSTORE); if (v && v !== tried) { clearInterval(t); finish(v); } }, 1000);
        document.body.appendChild(box);
        box.querySelector('input').focus();
      };
      if (document.body) show(); else addEventListener('DOMContentLoaded', show);
    });
  }

  // ---------- Firebase ----------
  let fb, db, base, connected = false;
  const boardWatchers = new Set(), playWatchers = new Set();
  let haveState = false;
  const notifyBoard = () => { if (!haveState) return; const b = boardState(); boardWatchers.forEach((f) => f(b)); };

  const ready = (async () => {
    const [app, rtdb] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js')]);
    fb = rtdb;
    db = rtdb.getDatabase(app.initializeApp(FIREBASE));
    rtdb.onValue(rtdb.ref(db, '.info/connected'), (s) => { connected = !!s.val(); });

    let pw = qs.get('k') || localStorage.getItem(KEYSTORE), message = '', tried = null;
    for (;;) {
      if (!pw) pw = localStorage.getItem(KEYSTORE) !== tried && localStorage.getItem(KEYSTORE) || await askPassword(message, tried);
      tried = pw;
      const k = await sha(pw);
      try {
        await rtdb.get(rtdb.ref(db, `e/${k}/m`));
        base = `e/${k}`;
        localStorage.setItem(KEYSTORE, pw);
        window.WPC_PASSWORD = pw;
        break;
      } catch (e) {
        if (!/permission/i.test(e.message || '')) { await new Promise((r) => setTimeout(r, 2000)); continue; }
        if (localStorage.getItem(KEYSTORE) === pw) localStorage.removeItem(KEYSTORE);
        pw = null; message = 'Wrong password, try again';
      }
    }

    // the look starts from the preset files beside this page, then what the design page saved
    let presetLook = {};
    await Promise.all([
      fetch('presets/wpc-hongkong-scoreboard.json', { cache: 'no-store' }).then((r) => r.json()).then((p) => {
        presetLook = Object.fromEntries(Object.entries(p).filter(([k]) => !['teams', 'serving', 'server', 'division', 'round', 'design'].includes(k)));
      }).catch(() => {}),
      fetch('presets/wpc-stinger-current.json', { cache: 'no-store' }).then((r) => r.json()).then((c) => {
        TITLE = [String(c.t1 || 'World Pickleball'), String(c.t2 || '')];
      }).catch(() => {}),
    ]);
    LOOK = { ...presetLook };

    await new Promise((resolve) => {
      let got = 0;
      const one = () => { if (++got === 2) { haveState = true; resolve(); } };
      let first1 = true, first2 = true;
      rtdb.onValue(rtdb.ref(db, base + '/m'), (s) => {
        S = parseState(s.val());
        if (first1) { first1 = false; one(); }
        notifyBoard();
      });
      rtdb.onValue(rtdb.ref(db, base + '/look'), (s) => {
        let saved = {};
        try { saved = JSON.parse(s.val() || '{}') || {}; } catch {}
        LOOK = { ...presetLook, ...saved };
        if (first2) { first2 = false; one(); }
        notifyBoard();
      });
    });
  })();

  async function online(ms = 5000) {
    await ready;
    const t0 = Date.now();
    while (!connected && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 150));
    if (!connected) throw new TypeError('Offline');
  }

  // change the match in one step; everyone watching gets it through onValue
  async function change(fn) {
    await online();
    let out;
    await fb.runTransaction(fb.ref(db, base + '/m'), (cur) => {
      S = parseState(cur);
      out = fn(S);
      return JSON.stringify(S);
    }, { applyLocally: false });
    return out;
  }

  async function playStinger() {
    await fb.set(fb.ref(db, base + '/play'), { at: Date.now(), division: S.setup.division, round: S.setup.round });
  }

  // ---------- the server's routes ----------
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  const siteBase = () => location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

  async function route(method, path, body) {
    if (method === 'GET' && path === '/info') {
      await ready;
      const k = encodeURIComponent(window.WPC_PASSWORD);
      // short addresses (no .html): GitHub Pages serves ref.html for /ref
      return reply(200, { ref: siteBase() + 'ref', scoreboard: siteBase() + 'scoreboard?k=' + k,
        stinger: siteBase() + 'stinger?live&k=' + k });
    }
    await online();
    if (path.startsWith('/api/')) {
      const r = method === 'GET' ? answerRef('GET', path.slice(5), {})
        : await change(() => answerRef(method, path.slice(5), body || {}));
      if (method !== 'GET' && r[0] === 200 && r[2] && S.setup.stinger_on_game) playStinger();
      return reply(r[0], r[1]);
    }
    if (method === 'GET' && path === '/setup') return reply(200, setupAnswer());
    if (method === 'GET' && path === '/state') return reply(200, boardState());
    if (method === 'POST' && path === '/setup') {
      await change((s) => applySetup(body || {}));
      return reply(200, { ok: true, match_id: S.match_id });
    }
    if (method === 'POST' && path === '/board') {
      await change((s) => { s.visible = !!(body || {}).visible; });
      return reply(200, { ok: true });
    }
    if (method === 'POST' && path === '/stinger') {
      await playStinger();
      const w = await fb.get(fb.ref(db, base + '/watch'));
      return reply(200, { ok: true, watching: w.exists() ? Object.keys(w.val()).length : 0 });
    }
    if (method === 'POST' && path === '/state') {
      const look = Object.fromEntries(Object.entries(body || {}).filter(([k]) => LOOK_KEYS.includes(k)));
      if (Object.keys(look).length) {
        await fb.runTransaction(fb.ref(db, base + '/look'), (cur) => {
          let saved = {};
          try { saved = JSON.parse(cur || '{}') || {}; } catch {}
          return JSON.stringify({ ...saved, ...look });
        }, { applyLocally: false });
      }
      return reply(200, boardState());
    }
    return reply(404, { detail: 'Not here' });
  }

  const ROUTES = /^\/(setup|state|info|board|stinger|api\/(match|scoring|undo))$/;
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : '';
    const path = url.split(/[?#]/)[0];
    if (!ROUTES.test(path)) return realFetch(input, init);
    const method = (init.method || 'GET').toUpperCase();
    let body = null;
    try { body = init.body ? JSON.parse(init.body) : null; } catch { return Promise.resolve(reply(400, { detail: 'Bad JSON' })); }
    return route(method, path, body);
  };

  // ---------- live feeds ----------
  const RealES = window.EventSource;
  window.EventSource = function (url) {
    const path = String(url).split(/[?#]/)[0];
    if (path !== '/events' && path !== '/stinger-events') return new RealES(url);
    const es = { onmessage: null, readyState: 1, close() { boardWatchers.delete(f); playWatchers.delete(f); es.readyState = 2; } };
    const f = (data) => { if (es.onmessage) es.onmessage({ data: JSON.stringify(data) }); };
    if (path === '/events') {
      ready.then(() => { boardWatchers.add(f); f(boardState()); });
    } else {
      ready.then(() => {
        // this page counts as a stinger in OBS while it's open
        const me = fb.push(fb.ref(db, base + '/watch'));
        fb.set(me, true); fb.onDisconnect(me).remove();
        let first = true;
        fb.onValue(fb.ref(db, base + '/play'), (s) => {
          if (first) { first = false; return; }      // only new plays, not the last one
          const p = s.val();
          if (p) f({ play: true, division: p.division || '', round: p.round || '' });
        });
      });
    }
    return es;
  };
})();
