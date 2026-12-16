// Calcul des liaisons vers le Cœur du Jura à partir de fichiers GTFS.
// Script commun : utilisé par build.mjs (Node 18+) et testable dans un navigateur.
// Toutes les fonctions sont attachées à globalThis.CDJ.
(function () {
  const CDJ = {};

  // ---------- Lecture d'un fichier ZIP (GTFS) ----------
  CDJ.unzip = function (buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Fichier ZIP illisible');
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)).split('/').pop();
      files[name] = { method, csize, off };
      p += 46 + nl + el + cl;
    }
    return {
      has: (name) => !!files[name],
      read: async (name) => {
        const f = files[name];
        if (!f) return '';
        const lnl = dv.getUint16(f.off + 26, true), lel = dv.getUint16(f.off + 28, true);
        const data = new Uint8Array(buf, f.off + 30 + lnl + lel, f.csize);
        if (f.method === 0) return new TextDecoder().decode(data);
        const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream());
        let t = '';
        const rd = s.getReader();
        for (;;) { const { value, done } = await rd.read(); if (done) break; t += value; }
        return t;
      }
    };
  };

  CDJ.parseCsv = function (t) {
    t = (t || '').replace(/^﻿/, '');
    const lines = t.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const split = (l) => {
      const o = []; let c = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
        else if (ch === '"') q = true;
        else if (ch === ',') { o.push(c); c = ''; }
        else c += ch;
      }
      o.push(c); return o;
    };
    const h = split(lines[0]).map((s) => s.trim());
    return lines.slice(1).map((l) => { const v = split(l); const o = {}; h.forEach((k, i) => (o[k] = v[i])); return o; });
  };

  CDJ.readGtfs = async function (buf) {
    const z = CDJ.unzip(buf);
    const G = {};
    for (const f of ['stops', 'routes', 'trips', 'stop_times', 'calendar', 'calendar_dates', 'feed_info']) {
      G[f] = z.has(f + '.txt') ? CDJ.parseCsv(await z.read(f + '.txt')) : [];
    }
    return G;
  };

  // ---------- Outils ----------
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const dist = (a, b) => {
    const R = 6371000, r = (x) => (x * Math.PI) / 180;
    const dLa = r(b[0] - a[0]), dLo = r(b[1] - a[1]);
    return 2 * R * Math.asin(Math.sqrt(Math.sin(dLa / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2));
  };
  const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const ymd = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');

  // Jours de service d'un flux GTFS : fonction (service_id, 'AAAAMMJJ') -> booléen
  CDJ.serviceFn = function (G) {
    const cal = {}; G.calendar.forEach((c) => (cal[c.service_id] = c));
    const ex = {}; G.calendar_dates.forEach((c) => ((ex[c.service_id] = ex[c.service_id] || {})[c.date] = c.exception_type));
    return (sid, date) => {
      const e = ex[sid] && ex[sid][date];
      if (e === '1') return true;
      if (e === '2') return false;
      const c = cal[sid];
      if (!c || date < c.start_date || date > c.end_date) return false;
      const d = new Date(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6));
      return c[WD[d.getDay()]] === '1';
    };
  };

  // Jours fériés français (fixes + Pâques)
  CDJ.holidays = function (y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    const easter = new Date(y, month - 1, day);
    const plus = (n) => { const x = new Date(easter); x.setDate(x.getDate() + n); return ymd(x); };
    return new Set(['0101', '0501', '0508', '0714', '0815', '1101', '1111', '1225'].map((s) => y + s).concat([plus(1), plus(39), plus(50)]));
  };

  // ---------- Construction du réseau ----------
  // stations : { clé: {uic:[...], name, lat, lon} } ; salins : {lat, lon, radius}
  CDJ.buildNetwork = function (sncf, mob, cfg) {
    // SNCF : nœud = gare parente
    const parent = {}, info = {};
    sncf.stops.forEach((s) => { info[s.stop_id] = s; parent[s.stop_id] = s.parent_station || s.stop_id; });
    const node = (id) => parent[id] || id;
    const sncfRoutes = {}; sncf.routes.forEach((r) => (sncfRoutes[r.route_id] = r));
    const trips = [];
    const byTrip = {};
    sncf.stop_times.forEach((st) => (byTrip[st.trip_id] = byTrip[st.trip_id] || []).push(st));
    const tripInfo = {}; sncf.trips.forEach((t) => (tripInfo[t.trip_id] = t));
    const inBox = (id) => { const p = info[node(id)] || info[id]; if (!p) return false; const la = +p.stop_lat, lo = +p.stop_lon; return la > cfg.box[0] && la < cfg.box[2] && lo > cfg.box[1] && lo < cfg.box[3]; };
    const sncfSvc = CDJ.serviceFn(sncf);
    for (const [tid, arr] of Object.entries(byTrip)) {
      if (!arr.some((x) => inBox(x.stop_id))) continue;
      arr.sort((a, b) => +a.stop_sequence - +b.stop_sequence);
      const t = tripInfo[tid]; if (!t) continue;
      trips.push({ id: 's' + tid, svc: (d) => sncfSvc(t.service_id, d), mob: false, line: null,
        st: arr.map((x) => ({ s: node(x.stop_id), a: toMin(x.arrival_time), d: toMin(x.departure_time) })) });
    }
    // Gares SNCF de référence (pour rattacher les arrêts de car)
    const stationCoords = Object.values(info).filter((s) => !s.parent_station).map((s) => ({ id: s.stop_id, c: [+s.stop_lat, +s.stop_lon] }));
    const names = {}; Object.values(info).forEach((s) => (names[s.stop_id] = s.stop_name));

    // Mobigo : seulement les lignes qui desservent Salins-les-Bains
    if (mob) {
      const mstops = {}; mob.stops.forEach((s) => (mstops[s.stop_id] = s));
      const isSal = (s) => s && (dist([+s.stop_lat, +s.stop_lon], [cfg.salins.lat, cfg.salins.lon]) < cfg.salins.radius);
      const mnode = (id) => {
        const s = mstops[id]; if (!s) return 'M' + id;
        if (isSal(s)) return 'SAL';
        const c = [+s.stop_lat, +s.stop_lon];
        for (const g of stationCoords) if (Math.abs(g.c[0] - c[0]) < 0.01 && dist(g.c, c) < 300) return g.id;
        return 'M' + id;
      };
      const mBy = {}; mob.stop_times.forEach((st) => (mBy[st.trip_id] = mBy[st.trip_id] || []).push(st));
      const mRoutes = {}; mob.routes.forEach((r) => (mRoutes[r.route_id] = r));
      const mSvc = CDJ.serviceFn(mob);
      mob.trips.forEach((t) => {
        const arr = mBy[t.trip_id]; if (!arr) return;
        if (!arr.some((x) => isSal(mstops[x.stop_id]))) return;
        arr.sort((a, b) => +a.stop_sequence - +b.stop_sequence);
        trips.push({ id: 'm' + t.trip_id, svc: (d) => mSvc(t.service_id, d), mob: true, line: (mRoutes[t.route_id] || {}).route_short_name || '',
          st: arr.map((x) => ({ s: mnode(x.stop_id), a: toMin(x.arrival_time), d: toMin(x.departure_time) })) });
      });
    }
    return { trips, names };
  };

  CDJ.connections = function (net, date) {
    const out = [];
    for (const t of net.trips) {
      if (!t.svc(date)) continue;
      for (let i = 0; i < t.st.length - 1; i++) {
        if (t.st[i].s === t.st[i + 1].s) continue;
        out.push({ t: t.id, f: t.st[i].s, to: t.st[i + 1].s, d: t.st[i].d, a: t.st[i + 1].a, mob: t.mob, line: t.line });
      }
    }
    out.sort((x, y) => x.d - y.d || x.a - y.a);
    return out;
  };

  // Connection Scan : arrivée au plus tôt depuis O à partir de t0, avec trace des correspondances
  CDJ.csa = function (C, O, D, t0, minTransfer) {
    const arr = {}, prev = {}, legs = {}, tr = {}, trFrom = {}, trLegs = {}, lines = {}, trLine = {};
    O.forEach((o) => { arr[o] = t0 - minTransfer; legs[o] = 0; lines[o] = []; });
    let best = Infinity, bd = null;
    for (const c of C) {
      if (c.d < t0) continue;
      if (c.d >= best) break;
      if (!tr[c.t]) {
        const ok = O.includes(c.f) ? c.d >= t0 : arr[c.f] !== undefined && arr[c.f] + minTransfer <= c.d;
        if (ok) { tr[c.t] = true; trFrom[c.t] = c.f; trLegs[c.t] = (legs[c.f] || 0) + 1; trLine[c.t] = (lines[c.f] || []).concat(c.mob ? [c.line] : []); }
      }
      if (tr[c.t] && (arr[c.to] === undefined || c.a < arr[c.to])) {
        arr[c.to] = c.a; prev[c.to] = trFrom[c.t]; legs[c.to] = trLegs[c.t]; lines[c.to] = trLine[c.t];
        if (D.includes(c.to) && c.a < best) { best = c.a; bd = c.to; }
      }
    }
    if (!bd) return null;
    const via = []; let s = bd, g = 0;
    while (!O.includes(s) && g < 8) { s = prev[s]; if (!O.includes(s)) via.unshift(s); g++; }
    return { a: best, legs: legs[bd], via, lines: lines[bd] };
  };

  // Liste des trajets utiles (Pareto : on ne garde pas un départ plus tôt qui arrive plus tard ou en même temps)
  CDJ.journeys = function (C, O, D, cfg) {
    const deps = [...new Set(C.filter((c) => O.includes(c.f)).map((c) => c.d))].sort((a, b) => b - a);
    const res = []; let bestArr = Infinity;
    for (const t of deps) {
      const r = CDJ.csa(C, O, D, t, cfg.minTransfer);
      if (r && r.a < bestArr) { bestArr = r.a; res.push({ d: t, ...r }); }
    }
    return res.reverse().filter((j) => j.a - j.d <= cfg.maxDuration);
  };

  // ---------- Choix de la semaine de référence ----------
  CDJ.pickWeeks = function (fromDate, endDate) {
    // renvoie une liste de semaines candidates {sem, sam, dim} (mardi, samedi, dimanche), hors jours fériés
    const weeks = [];
    const d = new Date(fromDate); d.setDate(d.getDate() + 7);
    while (d.getDay() !== 2) d.setDate(d.getDate() + 1);
    for (let w = 0; w < 6 && weeks.length < 2; w++) {
      const tue = new Date(d); tue.setDate(d.getDate() + 7 * w);
      const sat = new Date(tue); sat.setDate(tue.getDate() + 4);
      const sun = new Date(tue); sun.setDate(tue.getDate() + 5);
      const H = new Set([...CDJ.holidays(tue.getFullYear()), ...CDJ.holidays(sun.getFullYear())]);
      const k = { sem: ymd(tue), sam: ymd(sat), dim: ymd(sun) };
      if (k.dim > endDate) break;
      if (H.has(k.sem) || H.has(k.sam) || H.has(k.dim)) continue;
      // on évite la période des fêtes, où l'offre est souvent réduite
      if ([k.sem, k.sam, k.dim].some((x) => x.slice(4) >= '1219' || x.slice(4) <= '0104')) continue;
      weeks.push(k);
    }
    return weeks;
  };

  // ---------- Calcul complet ----------
  CDJ.compute = function (net, cfg, weeks) {
    const stationIds = (uics) => uics.map((u) => cfg.idPrefix + u);
    const dests = Object.fromEntries(Object.entries(cfg.dests).map(([k, v]) => [k, v.uic ? stationIds(v.uic) : ['SAL']]));
    const runWeek = (wk) => {
      const out = {}; let total = 0;
      for (const [dk, date] of Object.entries(wk)) {
        const C = CDJ.connections(net, date);
        for (const o of cfg.origins) {
          const O = stationIds(o.uic);
          for (const [dn, D] of Object.entries(dests)) {
            const a = CDJ.journeys(C, O, D, cfg), b = CDJ.journeys(C, D, O, cfg);
            ((out[o.key] = out[o.key] || {})[dn] = out[o.key][dn] || {})[dk] = { a, b };
            total += a.length + b.length;
          }
        }
      }
      return { out, total };
    };
    // On calcule deux semaines et on garde la plus complète (évite une semaine de travaux)
    let best = null, bestWeek = null;
    for (const wk of weeks) { const r = runWeek(wk); if (!best || r.total > best.total) { best = r; bestWeek = wk; } }
    if (!best) throw new Error('Aucune semaine de référence disponible');

    const clean = (id) => {
      const n = net.names[id] || id;
      return (cfg.rename[n] || n);
    };
    const origins = cfg.origins.map((o) => {
      const dd = {};
      for (const dn of Object.keys(dests)) {
        const r = best.out[o.key][dn];
        const viaCount = {}; const lineSet = new Set();
        let direct = 0, total = 0;
        for (const dk of ['sem', 'sam']) for (const j of r[dk].a) {
          total++;
          const v = j.via.filter((x) => x !== 'SAL').map(clean).filter((x) => !(dn === 'Salins' && x === cfg.salinsHub));
          if (dn !== 'Salins' && j.legs === 1) direct++;
          if (dn === 'Salins' && j.legs === 2) direct++;
          v.forEach((x) => (viaCount[x] = (viaCount[x] || 0) + 1));
          j.lines.forEach((l) => l && lineSet.add(l));
        }
        const days = ['sem', 'sam', 'dim'].map((dk) => {
          const a = r[dk].a, b = r[dk].b;
          const dur = a.map((x) => x.a - x.d).sort((p, q) => p - q);
          return a.length ? {
            n: a.length, direct: a.filter((x) => (dn === 'Salins' ? x.legs === 2 : x.legs === 1)).length,
            dmin: dur[0], dmed: dur[Math.floor(dur.length / 2)], first: a[0].d, last: a[a.length - 1].d,
            nRet: b.length, lastRet: b.length ? b[b.length - 1].d : null
          } : { n: 0, nRet: b.length, lastRet: b.length ? b[b.length - 1].d : null };
        });
        dd[dn] = { direct: total ? direct / total : 0, via: Object.entries(viaCount).sort((p, q) => q[1] - p[1]).map(([k]) => k), lines: [...lineSet], days };
      }
      return { key: o.key, label: o.label, dests: dd };
    });
    return { week: bestWeek, origins };
  };

  globalThis.CDJ = CDJ;
})();
