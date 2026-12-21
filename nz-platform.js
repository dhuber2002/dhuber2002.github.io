/*
  nz-platform.js – die "Plattform-Schicht" der App.

  Die App selbst (index.html) wurde ursprünglich als Claude-Artifact gebaut und spricht mit
  window.claude.use('db' | 'user' | 'assets' | 'sample' | 'dictation' | 'downloads').
  Diese Datei stellt genau diese Schnittstelle bereit – aber auf Basis von Supabase:

    db        -> Tabelle public.docs (ein Dokument = eine Zeile, Inhalt als JSON)
    user      -> angemeldeter Supabase-Nutzer
    assets    -> Supabase Storage, Bucket "assets" (Bilder/Screenshots)
    sample    -> Claude über die Edge Function "claude" (API-Schlüssel liegt nur dort)
    dictation -> Spracheingabe des Browsers (Web Speech API)
    downloads -> Datei-Download im Browser

  Außerdem: Anmeldemaske, Service Worker (Offline + Bilder), Import der Export-Datei, Abmelden.
*/
(function () {
  'use strict';
  const C = window.NZ_CONFIG;
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  window.NZP = { sb };

  let session = null, uid = null, readyResolve;
  const ready = new Promise(r => (readyResolve = r));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ------------------------------------------------------------------ Anmeldung */
  const css = document.createElement('style');
  css.textContent = `
  #nzLogin{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:16px;background:#141414;color:#ece8e2;font:16px/1.5 "Schibsted Grotesk",system-ui,sans-serif}
  #nzLogin form{width:min(380px,100%);display:grid;gap:12px}
  #nzLogin h1{font-size:30px;line-height:1.1;margin:0 0 4px}
  #nzLogin p{margin:0;color:#b9b2a8;font-size:14px}
  #nzLogin label{font-size:13px;color:#b9b2a8}
  #nzLogin input{width:100%;font:inherit;font-size:16px;padding:12px;border-radius:6px;border:1px solid #4a443d;background:#211e1b;color:#ece8e2;box-sizing:border-box}
  #nzLogin button{font:inherit;font-weight:600;min-height:46px;border-radius:6px;border:0;background:#c8371e;color:#fff;cursor:pointer}
  #nzLogin .err{color:#ffb4a5;min-height:1.4em}
  #nzLogin .bar{height:4px;background:#c8371e;border-radius:2px;width:64px}
  #nzBoot{position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#141414;color:#b9b2a8;font:15px system-ui,sans-serif}`;
  document.head.appendChild(css);

  function showBoot(t) { let b = document.getElementById('nzBoot'); if (!b) { b = document.createElement('div'); b.id = 'nzBoot'; document.body.appendChild(b) } b.textContent = t }
  function hideBoot() { document.getElementById('nzBoot')?.remove() }

  function loginUI() {
    hideBoot();
    if (document.getElementById('nzLogin')) return;
    const d = document.createElement('div');
    d.id = 'nzLogin';
    d.innerHTML = `<form autocomplete="on"><div class="bar"></div><h1>Aufgaben &amp; Notiz-Zentrale</h1><p>Bitte melde dich an.</p>
      <div><label for="nzMail">E-Mail</label><input id="nzMail" type="email" autocomplete="username" required></div>
      <div><label for="nzPw">Passwort</label><input id="nzPw" type="password" autocomplete="current-password" required></div>
      <button type="submit">Anmelden</button><div class="err" id="nzErr" role="alert"></div></form>`;
    document.body.appendChild(d);
    d.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = d.querySelector('button'), err = d.querySelector('#nzErr');
      btn.disabled = true; btn.textContent = 'Melde an …'; err.textContent = '';
      const { data, error } = await sb.auth.signInWithPassword({ email: d.querySelector('#nzMail').value.trim(), password: d.querySelector('#nzPw').value });
      if (error) { err.textContent = error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort stimmt nicht.' : error.message; btn.disabled = false; btn.textContent = 'Anmelden'; return }
      onSession(data.session);
    });
    setTimeout(() => d.querySelector('#nzMail').focus(), 50);
  }

  function authObj() { return session && { token: session.access_token, uid: session.user.id, url: C.supabaseUrl, key: C.supabaseKey } }
  function postAuth() { try { navigator.serviceWorker?.controller?.postMessage({ type: 'auth', auth: authObj() }) } catch (e) { } }

  function onSession(s) {
    session = s; uid = s.user.id; postAuth();
    document.getElementById('nzLogin')?.remove();
    hideBoot(); readyResolve(); runApp();
  }

  async function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    try {
      await navigator.serviceWorker.register('./sw.js');
      if (!navigator.serviceWorker.controller) {
        await Promise.race([new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })), new Promise(r => setTimeout(r, 4000))]);
      }
      navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'need-auth' && e.ports[0]) e.ports[0].postMessage(authObj()) });
    } catch (e) { console.warn('Service Worker nicht verfügbar', e) }
  }

  function runApp() {
    if (window.__nzRan) return; window.__nzRan = true;
    document.querySelectorAll('script[type="text/app"]').forEach(s => { const n = document.createElement('script'); n.textContent = s.textContent; document.body.appendChild(n) });
    setTimeout(injectSettings, 0);
  }

  async function boot() {
    showBoot('Lade …');
    await registerSW();
    const { data } = await sb.auth.getSession();
    sb.auth.onAuthStateChange((ev, s) => {
      if (s) { session = s; postAuth() }
      if (ev === 'SIGNED_OUT') location.reload();
    });
    if (data.session) onSession(data.session); else loginUI();
  }

  /* ------------------------------------------------------------------ db */
  const collOf = p => p.split('/').slice(0, -1).join('/');
  const lastSeg = p => p.split('/').pop();
  const listeners = new Map();        // collection -> Set({cb, err})
  const timers = {};
  let channel = null;

  async function loadColl(c) {
    const out = []; let from = 0;
    for (;;) {
      const { data, error } = await sb.from('docs').select('path,data').eq('owner', uid).eq('collection', c).range(from, from + 999);
      if (error) throw error;
      out.push(...data); if (data.length < 1000) break; from += 1000;
    }
    return out;
  }
  const snap = rows => ({ metadata: { fromCache: false }, docs: rows.map(r => ({ id: lastSeg(r.path), data: () => r.data })) });
  async function refresh(c) {
    const set = listeners.get(c); if (!set || !set.size) return;
    try { const rows = await loadColl(c); set.forEach(l => l.cb(snap(rows))) }
    catch (e) { set.forEach(l => l.err && l.err(e)) }
  }
  const schedule = (c, ms) => { clearTimeout(timers[c]); timers[c] = setTimeout(() => refresh(c), ms ?? 300) };
  function ensureChannel() {
    if (channel) return;
    channel = sb.channel('docs-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'owner=eq.' + uid }, p => {
        const c = (p.new && p.new.collection) || (p.old && p.old.collection);
        if (c) schedule(c); else listeners.forEach((_, k) => schedule(k));
      })
      .subscribe();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && uid) listeners.forEach((_, k) => schedule(k, 50)) });
  addEventListener('online', () => listeners.forEach((_, k) => schedule(k, 50)));

  const db = {
    collection: c => ({
      onSnapshot(cb, err) {
        let set = listeners.get(c); if (!set) { set = new Set(); listeners.set(c, set) }
        const l = { cb, err }; set.add(l); ensureChannel(); refresh(c);
        return () => set.delete(l);
      },
      async get() { return snap(await loadColl(c)) }
    }),
    doc: p => ({
      async set(data) {
        const { error } = await sb.from('docs').upsert({ owner: uid, path: p, collection: collOf(p), data, updated_at: new Date().toISOString() }, { onConflict: 'owner,path' });
        if (error) throw error; schedule(collOf(p), 800);
      },
      async delete() {
        const { error } = await sb.from('docs').delete().eq('owner', uid).eq('path', p);
        if (error) throw error; schedule(collOf(p), 800);
      },
      async get() {
        const { data, error } = await sb.from('docs').select('data').eq('owner', uid).eq('path', p).maybeSingle();
        if (error) throw error; return { exists: !!data, data: () => data?.data };
      }
    })
  };

  /* ------------------------------------------------------------------ assets (Bilder) */
  const assets = {
    async upload(file) {
      const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^a-z0-9]/gi, '');
      const { error } = await sb.storage.from('assets').upload(uid + '/' + id, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (error) throw error;
      return { id, url: '/_blob/' + id, sizeBytes: file.size, contentType: file.type };
    },
    async delete(id) { await sb.storage.from('assets').remove([uid + '/' + id]) },
    async list() { const { data } = await sb.storage.from('assets').list(uid, { limit: 1000 }); return { assets: (data || []).map(f => ({ id: f.name, url: '/_blob/' + f.name })) } }
  };

  /* ------------------------------------------------------------------ sample (Claude) */
  async function callClaude(body, onDelta) {
    const r = await fetch(C.supabaseUrl + '/functions/v1/claude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token, apikey: C.supabaseKey },
      body: JSON.stringify(body)
    });
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).error } catch (e) { }
      throw { code: r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_granted' : 'error', message: m || ('HTTP ' + r.status) };
    }
    return readStream(r.body, onDelta);
  }

  // Liest die Streaming-Antwort von Claude (Server-Sent Events) und baut daraus die Inhaltsblöcke.
  // Eine Antwort besteht aus Blöcken in fester Reihenfolge, z. B.:
  //   [ {type:'text', text:'Ich lege die Aufgabe an.'},
  //     {type:'tool_use', id:'toolu_…', name:'aufgabe_anlegen', input:{titel:'…'}} ]
  // Text kommt Stück für Stück als "text_delta", die Werkzeug-Eingabe als "input_json_delta"
  // (JSON in Teilstücken, erst am Blockende vollständig und lesbar).
  async function readStream(stream, onDelta) {
    const rd = stream.getReader(), dec = new TextDecoder();
    let buf = '', text = '', stop = null;
    const blocks = [];
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const js = line.slice(5).trim(); if (!js || js === '[DONE]') continue;
        let ev; try { ev = JSON.parse(js) } catch (e) { continue }
        if (ev.type === 'content_block_start') {
          const b = ev.content_block || {};
          blocks[ev.index] = b.type === 'tool_use' ? { type: 'tool_use', id: b.id, name: b.name, json: '' }
            : b.type === 'text' ? { type: 'text', text: '' } : null;
        } else if (ev.type === 'content_block_delta' && ev.delta) {
          const b = blocks[ev.index];
          if (ev.delta.type === 'text_delta') { text += ev.delta.text; if (b) b.text += ev.delta.text; onDelta && onDelta(text, ev.delta.text) }
          else if (ev.delta.type === 'input_json_delta' && b) b.json += ev.delta.partial_json || '';
        } else if (ev.type === 'content_block_stop') {
          const b = blocks[ev.index];
          if (b && b.type === 'tool_use') { try { b.input = b.json ? JSON.parse(b.json) : {} } catch (e) { b.input = {} } delete b.json }
        }
        else if (ev.type === 'message_delta') stop = ev.delta && ev.delta.stop_reason;
        else if (ev.type === 'error') throw { code: ev.error?.type === 'overloaded_error' ? 'rate_limited' : 'error', message: ev.error?.message || 'Claude-Fehler' };
      }
    }
    // Leere Textblöcke weglassen – die API nimmt sie im nächsten Schritt nicht an.
    const content = blocks.filter(b => b && !(b.type === 'text' && !b.text));
    return { text, stop, content };
  }
  const blobToB64 = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(b) });
  async function sample(input, opts = {}) {
    if (!C.aiEnabled) throw { code: 'not_granted', message: 'KI ist noch nicht eingerichtet (config.js: aiEnabled).' };
    const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ ...m }));
    if (opts.images && opts.images.length) {
      const last = messages[messages.length - 1], parts = [];
      for (const b of opts.images) parts.push({ type: 'image', source: { type: 'base64', media_type: b.type || 'image/png', data: await blobToB64(b) } });
      parts.push({ type: 'text', text: typeof last.content === 'string' ? last.content : '' });
      last.content = parts;
    }
    const tier = opts.modelTier || 'default';
    const model = C.models[tier] || C.models.default;
    const max_tokens = tier === 'complex' ? 12000 : tier === 'quick' ? 2000 : 6000;
    const r = await callClaude({ model, max_tokens, messages }, opts.onText ? (t, d) => opts.onText({ text: t, delta: d }) : null);
    return { text: r.text, truncated: r.stop === 'max_tokens' };
  }
  sample.json = async (input, opts = {}) => {
    const add = '\n\nAntworte ausschließlich mit gültigem JSON. Kein Text davor oder danach, kein Codeblock.';
    const r = await sample(typeof input === 'string' ? input + add : input, { ...opts, onText: null });
    let t = r.text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const s = t.search(/[\{\[]/); if (s > 0) t = t.slice(s);
    const e = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (e >= 0) t = t.slice(0, e + 1);
    return JSON.parse(t);
  };
  sample.limits = async () => ({ images: true, webSearch: false });

  /*
    sample.agent – die Agent-Schleife (Tool Use).

      1. App schickt: Nachricht + Liste der Werkzeuge (tools)
      2. Claude antwortet. stop_reason = "tool_use"  -> Claude möchte Werkzeuge benutzen
      3. App führt jedes gewünschte Werkzeug aus (opts.runTool) …
      4. … und schickt die Ergebnisse als "tool_result" zurück (gleiche tool_use_id!)
      5. Weiter bei 2 – bis Claude mit stop_reason = "end_turn" fertig ist.

    So kann Claude erst nachsehen (z. B. Notizen suchen), dann handeln (Aufgabe anlegen)
    und am Ende in eigenen Worten bestätigen. maxRounds verhindert Endlosschleifen.

    opts: system, tools, runTool(name, input) -> Ergebnis, onText({text}), onTool({name, input}),
          modelTier, maxRounds
  */
  sample.agent = async (input, opts = {}) => {
    if (!C.aiEnabled) throw { code: 'not_granted', message: 'KI ist noch nicht eingerichtet (config.js: aiEnabled).' };
    const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ ...m }));
    const tier = opts.modelTier || 'default';
    const model = C.models[tier] || C.models.default;
    const max_tokens = tier === 'complex' ? 12000 : tier === 'quick' ? 2000 : 6000;
    const maxRounds = opts.maxRounds || 8;
    let all = '';
    for (let round = 1; round <= maxRounds; round++) {
      const before = all;
      const join = t => (before && t ? before + '\n\n' + t : before + t);
      const r = await callClaude(
        { model, max_tokens, messages, ...(opts.system ? { system: opts.system } : {}), ...(opts.tools ? { tools: opts.tools } : {}) },
        opts.onText ? t => opts.onText({ text: join(t) }) : null
      );
      all = join(r.text);
      // Claudes Antwort (Text + Werkzeugwünsche) gehört in den Verlauf, sonst versteht Claude die Ergebnisse nicht.
      messages.push({ role: 'assistant', content: r.content.map(b => b.type === 'tool_use' ? { type: 'tool_use', id: b.id, name: b.name, input: b.input || {} } : { type: 'text', text: b.text }) });
      if (r.stop !== 'tool_use') return { text: all, truncated: r.stop === 'max_tokens', rounds: round };

      const results = [];
      for (const b of r.content.filter(b => b.type === 'tool_use')) {
        opts.onTool && opts.onTool({ name: b.name, input: b.input || {} });
        let out;
        try { out = await opts.runTool(b.name, b.input || {}) } catch (e) { out = { fehler: String(e?.message || e) } }
        results.push({
          type: 'tool_result', tool_use_id: b.id,
          content: typeof out === 'string' ? out : JSON.stringify(out),
          ...(out && typeof out === 'object' && out.fehler ? { is_error: true } : {})
        });
      }
      messages.push({ role: 'user', content: results });
    }
    return { text: all + '\n\n(Abgebrochen: zu viele Schritte hintereinander.)', truncated: false, rounds: maxRounds };
  };

  /* ------------------------------------------------------------------ Diktieren */
  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
    let rec = null, fin = null, part = null, state = null;
    return {
      start() {
        rec = new SR(); rec.lang = 'de-DE'; rec.continuous = true; rec.interimResults = !!part;
        rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) fin && fin({ text: r[0].transcript.trim() }); else part && part({ text: r[0].transcript }) } };
        rec.onstart = () => state && state({ state: 'listening' });
        rec.onend = () => state && state({ state: 'idle', reason: 'stopped' });
        rec.onerror = e => state && state({ state: 'idle', reason: e.error });
        rec.start(); return Promise.resolve();
      },
      stop() { try { rec && rec.stop() } catch (e) { } return Promise.resolve() },
      onFinal(f) { fin = f }, onPartial(f) { part = f }, onState(f) { state = f }
    };
  }

  /* ------------------------------------------------------------------ Downloads */
  const downloads = {
    async save({ filename, data, mimeType }) {
      const b = data instanceof Blob ? data : new Blob([data], { type: mimeType || 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename || 'export';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 2000);
    }
  };

  /* ------------------------------------------------------------------ window.claude */
  const dictation = makeDictation();
  window.claude = {
    use: async name => {
      await ready;
      switch (name) {
        case 'db': return db;
        case 'user': return { id: async () => uid };
        case 'assets': return assets;
        case 'sample': return C.aiEnabled ? sample : null;
        case 'dictation': return dictation;
        case 'downloads': return downloads;
        default: return null;
      }
    }
  };

  /* ------------------------------------------------------------------ Einstellungen: Import & Abmelden */
  async function importFile(file, st) {
    const j = JSON.parse(await file.text());
    if (j.format !== 'nz-export-1' || !Array.isArray(j.docs)) throw new Error('Das ist keine Export-Datei der Notiz-Zentrale.');
    const retry = async (fn, tries = 3) => { let last; for (let t = 0; t < tries; t++) { try { const r = await fn(); if (r && r.error) throw r.error; return r } catch (e) { last = e; await new Promise(r => setTimeout(r, 800 * (t + 1))) } } throw last };
    // 1) Bilder
    const ids = Object.keys(j.assets || {}); let n = 0; const badImg = [];
    for (const id of ids) {
      st(`Bilder ${++n} von ${ids.length} …`);
      try {
        const blob = await (await fetch(j.assets[id])).blob();
        await retry(() => sb.storage.from('assets').upload(uid + '/' + id, blob, { contentType: blob.type || 'image/png', upsert: true }));
      } catch (e) { badImg.push(id); console.warn('Bild', id, e) }
    }
    // 2) Einträge – Seiten zuerst, Struktur/Einstellungen zuletzt, in kleinen Paketen
    const rows = j.docs.map(d => {
      const p = d.path.replace(/^data\/users\/[^/]+/, 'data/users/' + uid);
      return { owner: uid, path: p, collection: collOf(p), data: d.data, updated_at: new Date().toISOString() };
    }).sort((a, b) => (a.data.kind === 'struct' || a.data.kind === 'settings' ? 1 : 0) - (b.data.kind === 'struct' || b.data.kind === 'settings' ? 1 : 0));
    const B = 20, badRows = [];
    for (let i = 0; i < rows.length; i += B) {
      st(`Einträge ${Math.min(i + B, rows.length)} von ${rows.length} …`);
      const chunk = rows.slice(i, i + B);
      try { await retry(() => sb.from('docs').upsert(chunk, { onConflict: 'owner,path' })) }
      catch (e) {
        for (const r of chunk) { try { await retry(() => sb.from('docs').upsert(r, { onConflict: 'owner,path' })) } catch (e2) { badRows.push(r.path.split('/').pop() + ': ' + (e2.message || e2)) } }
      }
    }
    // 3) Kontrolle: Ist wirklich alles in der Datenbank?
    st('Prüfe, ob alles angekommen ist …');
    const want = new Set(rows.map(r => r.path)); const have = new Set(); let from = 0;
    for (;;) { const { data, error } = await sb.from('docs').select('path').eq('owner', uid).range(from, from + 999); if (error) break; data.forEach(r => have.add(r.path)); if (data.length < 1000) break; from += 1000 }
    const missing = [...want].filter(p => !have.has(p));
    const ok = rows.length - missing.length;
    if (missing.length || badImg.length || badRows.length) {
      st(`Teilweise übernommen: ${ok} von ${rows.length} Einträgen, ${ids.length - badImg.length} von ${ids.length} Bildern. ` +
        (badRows.length ? 'Fehler: ' + badRows.slice(0, 3).join(' | ') + ' ' : '') + 'Starte den Import einfach nochmal – Vorhandenes wird nur überschrieben, nichts doppelt.');
      return;
    }
    st(`Fertig ✓ Alle ${rows.length} Einträge und ${ids.length} Bilder sind in der Datenbank (geprüft). Die App lädt neu …`);
    setTimeout(() => location.reload(), 2500);
  }

  function injectSettings() {
    const row = document.getElementById('st-exrow'); if (!row || document.getElementById('nzImp')) return;
    row.insertAdjacentHTML('beforeend', `<button class="ghost" id="nzImpBtn">Export-Datei importieren</button><input type="file" id="nzImp" accept=".json,application/json" style="display:none">`);
    const out = document.getElementById('st-export-st');
    document.getElementById('nzImpBtn').addEventListener('click', () => document.getElementById('nzImp').click());
    document.getElementById('nzImp').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { await importFile(f, t => out.textContent = t) } catch (err) { out.textContent = 'Import fehlgeschlagen: ' + (err.message || err) }
    });
    const box = row.closest('.ovp');
    box.insertAdjacentHTML('beforeend', `<h2 style="margin-top:22px;font-size:20px">Konto</h2><p class="mute">Angemeldet als ${esc(session?.user?.email || '')}</p>
      <div class="row"><button class="ghost" id="nzPwBtn">Passwort ändern</button><button class="ghost" id="nzOut">Abmelden</button></div>
      <form id="nzPwForm" class="hide" style="margin-top:12px;display:grid;gap:10px;max-width:360px" autocomplete="on">
        <input type="email" autocomplete="username" value="${esc(session?.user?.email || '')}" style="display:none" aria-hidden="true" tabindex="-1">
        <div><label for="nzPw1">Neues Passwort (mind. 10 Zeichen)</label><input id="nzPw1" type="password" autocomplete="new-password" minlength="10" required></div>
        <div><label for="nzPw2">Neues Passwort wiederholen</label><input id="nzPw2" type="password" autocomplete="new-password" minlength="10" required></div>
        <div class="row"><button class="acc" type="submit">Neues Passwort speichern</button></div>
        <p class="mute" id="nzPwSt" role="status"></p>
      </form>`);
    document.getElementById('nzOut').addEventListener('click', async () => { await sb.auth.signOut(); location.reload() });
    const pf = document.getElementById('nzPwForm');
    document.getElementById('nzPwBtn').addEventListener('click', () => { pf.classList.toggle('hide'); if (!pf.classList.contains('hide')) document.getElementById('nzPw1').focus() });
    pf.addEventListener('submit', async e => {
      e.preventDefault();
      const a = document.getElementById('nzPw1'), b = document.getElementById('nzPw2'), s = document.getElementById('nzPwSt'), btn = pf.querySelector('button[type=submit]');
      if (a.value.length < 10) { s.textContent = 'Bitte mindestens 10 Zeichen.'; return }
      if (a.value !== b.value) { s.textContent = 'Die beiden Passwörter sind nicht gleich.'; return }
      btn.disabled = true; s.textContent = 'Speichere …';
      const { error } = await sb.auth.updateUser({ password: a.value });
      btn.disabled = false;
      if (error) {
        s.textContent = /different from the old|same/i.test(error.message) ? 'Das neue Passwort muss sich vom alten unterscheiden.'
          : /reauthentic|recent/i.test(error.message) ? 'Bitte einmal abmelden, neu anmelden und es dann nochmal versuchen.'
          : 'Ging nicht: ' + error.message;
        return;
      }
      a.value = ''; b.value = '';
      s.textContent = 'Passwort geändert ✓ Aktualisiere den Eintrag auch in deinem Passwort-Manager.';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
