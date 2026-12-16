// Paramètres du calcul : villes de départ, destinations et sources de données.
globalThis.CDJ_CONFIG = {
  sources: {
    // GTFS national SNCF (TGV, Intercités, TER) — licence ODbL
    sncf: 'https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip',
    // GTFS Mobigo Jura (Région Bourgogne-Franche-Comté) — Licence Ouverte. Identifiant de ressource data.gouv.fr
    mobigoJuraResource: '4001fba7-6078-4345-8859-f424b787c3a7'
  },
  idPrefix: 'StopArea:OCE',
  origins: [
    { key: 'Paris', label: 'Paris', uic: ['87686006'] },
    { key: 'Besancon', label: 'Besançon', uic: ['87718007', '87300863'] },
    { key: 'Dole', label: 'Dole', uic: ['87713412'] },
    { key: 'Dijon', label: 'Dijon', uic: ['87713040'] },
    { key: 'Lyon', label: 'Lyon', uic: ['87723197', '87722025'] }
  ],
  dests: {
    Arbois: { label: 'Arbois', uic: ['87718155'] },
    Poligny: { label: 'Poligny', uic: ['87718189'] },
    Salins: { label: 'Salins-les-Bains' }
  },
  salins: { lat: 46.9386, lon: 5.8790, radius: 2500 },
  salinsHub: 'Mouchard',
  box: [45.5, 4.3, 47.6, 6.6],
  minTransfer: 5,
  maxDuration: 300,
  rename: {
    'Besançon Viotte': 'Besançon',
    'Besançon Franche-Comté TGV': 'Besançon TGV',
    'Lyon Part Dieu': 'Lyon Part-Dieu',
    'Paris Gare de Lyon Hall 1 - 2': 'Paris gare de Lyon'
  }
};
