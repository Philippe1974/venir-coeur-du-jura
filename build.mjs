// Télécharge les horaires ouverts SNCF et Mobigo Jura, calcule les liaisons
// et écrit data.json. Lancé chaque semaine par GitHub Actions (Node 20).
import { writeFile } from 'node:fs/promises';
import './config.js';
import './compute.js';

const cfg = globalThis.CDJ_CONFIG;
const CDJ = globalThis.CDJ;

async function download(url, label) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${label} : HTTP ${r.status}`);
  const buf = await r.arrayBuffer();
  console.log(`${label} : ${(buf.byteLength / 1e6).toFixed(1)} Mo`);
  return buf;
}

async function main() {
  const sncf = await CDJ.readGtfs(await download(cfg.sources.sncf, 'GTFS SNCF'));
  const res = await (await fetch(`https://www.data.gouv.fr/api/2/datasets/resources/${cfg.sources.mobigoJuraResource}/`)).json();
  const mob = await CDJ.readGtfs(await download(res.resource.url, 'GTFS Mobigo Jura'));

  const sncfFeed = sncf.feed_info[0] || {};
  const sncfEnd = sncfFeed.feed_end_date || [...new Set(sncf.calendar_dates.map((c) => c.date))].sort().pop();
  const mobEnd = mob.calendar.map((c) => c.end_date).sort().pop() || sncfEnd;
  const end = sncfEnd < mobEnd ? sncfEnd : mobEnd;

  const weeks = CDJ.pickWeeks(new Date(), end);
  const net = CDJ.buildNetwork(sncf, mob, cfg);
  const r = CDJ.compute(net, cfg, weeks);

  // Contrôle de cohérence : on ne remplace pas de bonnes données par un calcul vide
  const total = r.origins.reduce((s, o) => s + Object.values(o.dests).reduce((t, d) => t + d.days[0].n, 0), 0);
  if (total < 30) throw new Error(`Calcul suspect : seulement ${total} trajets en semaine. data.json non modifié.`);

  const data = {
    generated: new Date().toISOString().slice(0, 10),
    week: r.week,
    sources: { sncf: sncfFeed.feed_version || '', sncfEnd, mobigoEnd: mobEnd },
    hub: cfg.salinsHub,
    dests: Object.fromEntries(Object.entries(cfg.dests).map(([k, v]) => [k, v.label])),
    origins: r.origins
  };
  // Écrit à chaque fois (la date de mise à jour change) : le commit hebdomadaire
  // évite aussi que GitHub ne suspende la tâche après 60 jours sans activité.
  await writeFile('data.json', JSON.stringify(data));
  console.log(`data.json mis à jour (${total} trajets en semaine, semaine du ${r.week.sem}).`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
