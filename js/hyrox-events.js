// Courses HYROX depuis janvier 2025 : date de début et ville. Liste tenue à la
// main (hyranking.com et tryformd.com comparés le 23 décembre 2026, calendrier
// officiel de hyrox.com pour 2027). Le site ne se connecte à aucun d'eux.
// Une course n'est proposée qu'à partir de sa date. Son identifiant,
// « 2026-09-17-maastricht », est enregistré dans les temps HYROX du membre
// (raceId, js/hyrox-race-data.js) : ne jamais changer une date ou un nom déjà
// publié, sinon la course choisie n'est plus retrouvée.
(() => {
  const EVENTS = `
2025-01-24 Manchester
2025-02-01 Auckland
2025-02-01 Las Vegas
2025-02-01 Maastricht
2025-02-01 Turin
2025-02-08 Guadalajara
2025-02-08 Saint-Gall
2025-02-08 Toulouse
2025-02-15 Bilbao
2025-02-22 Katowice
2025-02-22 Vienne
2025-02-27 Rotterdam
2025-03-01 Brisbane
2025-03-01 Johannesburg
2025-03-01 Karlsruhe
2025-03-08 Valence (Espagne)
2025-03-12 Glasgow
2025-03-14 Copenhague
2025-03-15 Houston
2025-03-21 Malaga
2025-03-29 Washington
2025-04-05 Malines
2025-04-05 Monterrey
2025-04-05 Shanghai
2025-04-10 Cologne
2025-04-12 Charjah
2025-04-12 Taipei
2025-04-12 Varsovie
2025-04-18 Paris
2025-04-19 Miami Beach
2025-04-25 Barcelone
2025-04-26 Atlanta
2025-05-03 Londres
2025-05-03 Mumbai
2025-05-09 Heerenveen
2025-05-16 Berlin
2025-05-17 Incheon
2025-05-24 Bangkok
2025-05-30 Cardiff
2025-05-30 New York
2025-05-30 Rimini
2025-05-31 Riga
2025-06-12 Chicago (championnats du monde)
2025-06-28 Singapour
2025-07-04 Sydney
2025-07-19 Abou Dabi
2025-07-19 Delhi
2025-07-19 Le Cap
2025-07-26 Hong Kong
2025-08-09 Yokohama
2025-08-23 Pékin
2025-09-05 Perth
2025-09-06 Acapulco
2025-09-07 Mumbai
2025-09-19 Maastricht
2025-09-20 São Paulo
2025-09-26 Boston
2025-09-26 Oslo
2025-09-26 Rome
2025-10-02 Hambourg
2025-10-03 Toronto
2025-10-11 Genève
2025-10-12 Gdansk
2025-10-17 Valence (Espagne)
2025-10-22 Birmingham
2025-10-22 Paris
2025-10-31 Atlanta
2025-10-31 Stuttgart
2025-11-07 Mexico
2025-11-08 Séoul
2025-11-12 Dublin
2025-11-14 Chicago
2025-11-20 Bordeaux
2025-11-21 Dallas
2025-11-22 Shanghai
2025-11-27 Madrid
2025-11-28 Utrecht
2025-11-29 Johannesburg
2025-11-29 Rio de Janeiro
2025-11-29 Singapour
2025-12-04 Londres
2025-12-05 Vérone
2025-12-11 Melbourne
2025-12-12 Anaheim
2025-12-12 Francfort
2025-12-12 Gand
2025-12-13 Poznan
2025-12-18 Stockholm
2025-12-20 Shenzhen
2025-12-20 Vancouver
2026-01-16 Saint-Gall
2026-01-21 Amsterdam
2026-01-21 Manchester
2026-01-29 Auckland
2026-01-29 Phoenix
2026-01-30 Osaka
2026-01-30 Turin
2026-02-06 Vienne
2026-02-07 Bilbao
2026-02-07 Guadalajara
2026-02-12 Nice
2026-02-13 Istanbul
2026-02-20 Las Vegas
2026-02-21 Katowice
2026-02-28 Fortaleza
2026-02-28 Taipei
2026-03-07 Washington
2026-03-11 Glasgow
2026-03-13 Cancún
2026-03-13 Copenhague
2026-03-19 Toulouse
2026-03-20 Bangkok
2026-03-20 Londres (championnats EMEA)
2026-03-21 Pékin
2026-03-24 Londres Olympia
2026-03-26 Houston
2026-03-26 Malines
2026-04-03 Le Cap
2026-04-03 Miami Beach
2026-04-03 Singapour
2026-04-04 Bologne
2026-04-09 Brisbane
2026-04-11 Bangalore
2026-04-11 Wuhan
2026-04-15 Rotterdam
2026-04-16 Cologne
2026-04-16 Malaga
2026-04-16 Varsovie
2026-04-18 Monterrey
2026-04-23 Paris Grand Palais
2026-04-25 São Paulo
2026-04-29 Cardiff
2026-05-01 Lisbonne
2026-05-08 Hong Kong
2026-05-09 Helsinki
2026-05-14 Barcelone
2026-05-14 Heerenveen
2026-05-14 Ottawa
2026-05-15 Incheon
2026-05-16 Puebla
2026-05-16 Shanghai
2026-05-20 Lyon
2026-05-22 Berlin
2026-05-28 New York
2026-05-28 Rimini
2026-05-30 Johannesburg
2026-05-30 Riga
2026-06-13 Buenos Aires
2026-06-18 Stockholm (championnats du monde)
2026-06-27 Jakarta
2026-07-01 Sydney
2026-07-04 Hangzhou
2026-07-24 Delhi
2026-08-01 Chengdu
2026-08-01 Istanbul
2026-08-06 Chiba
2026-08-13 Bangkok
2026-08-14 Le Cap
2026-08-15 Shenzhen
2026-08-21 Perth
2026-09-03 Washington
2026-09-04 Tenerife
2026-09-05 Acapulco
2026-09-05 Athènes
2026-09-10 Pékin
2026-09-17 Maastricht
2026-09-17 Mumbai
2026-09-18 Salt Lake City
2026-09-19 Izmir
2026-09-23 Rome
2026-09-25 Oslo
2026-09-30 Bordeaux
2026-10-01 Karlsruhe
2026-10-01 Toronto
2026-10-08 Boston
2026-10-09 Genève
2026-10-10 Gdansk
2026-10-15 Valence (Espagne)
2026-10-17 Budapest
2026-10-17 São Paulo
2026-10-22 Tampa
2026-10-23 Abou Dabi
2026-10-27 Birmingham
2026-10-28 Hambourg
2026-10-29 Mexico
2026-10-29 Nice
2026-11-11 Barcelone
2026-11-11 Dublin
2026-11-11 Düsseldorf
2026-11-12 Denver
2026-11-13 Séoul
2026-11-14 Le Caire
2026-11-18 Dallas
2026-11-20 Canton (Guangzhou)
2026-11-20 Poznan
2026-11-21 Rio de Janeiro
2026-11-26 Gujarat
2026-11-26 Johannesburg
2026-11-26 Singapour
2026-11-26 Utrecht
2026-11-27 Dubaï
2026-12-02 Londres
2026-12-03 Anaheim
2026-12-04 Milan
2026-12-05 Sanya
2026-12-09 Melbourne
2026-12-09 Nashville
2026-12-10 Francfort
2026-12-10 Kuala Lumpur
2026-12-10 Stockholm
2026-12-12 Paris
2026-12-17 Gand
2026-12-17 Vancouver
2026-12-18 Helsinki
2027-01-07 Hong Kong
2027-01-16 Noida
2027-01-20 Manchester
2027-01-21 Osaka
2027-01-22 Amsterdam
2027-01-28 Vérone
2027-02-03 Toulouse
2027-02-04 Auckland
2027-02-05 Bilbao
2027-02-11 Bangkok
2027-02-11 Chicago
2027-02-12 Bâle
2027-02-17 Cancún
2027-02-19 Katowice
2027-02-19 Vienne
2027-02-25 Phoenix
2027-02-26 Shanghai
2027-03-03 Malines
2027-03-06 Hanoï
2027-03-06 Santiago
2027-03-10 Glasgow
2027-03-12 Las Vegas
2027-03-12 Taipei
2027-03-17 Madrid
2027-03-19 Buenos Aires
2027-03-19 Guadalajara
2027-03-25 Copenhague
2027-03-25 Le Cap
2027-03-26 Miami Beach
2027-03-31 Brisbane
2027-04-01 Houston
2027-04-01 Rotterdam
2027-04-02 Bari
2027-04-07 Varsovie
2027-04-08 Cologne
2027-04-08 Paris Grand Palais
2027-04-15 Malaga
2027-04-16 Helsinki
2027-04-16 Monterrey
2027-04-16 Nagoya
2027-04-21 Ottawa
2027-04-23 Atlanta
2027-04-24 Londres Olympia
2027-05-07 Cracovie
2027-05-07 Minneapolis
2027-05-08 São Paulo
2027-05-12 Lyon
2027-05-13 Incheon
2027-05-13 San Diego
2027-05-14 Singapour
2027-05-19 Bangalore
2027-05-20 Cardiff
2027-05-21 Berlin
2027-05-21 Portland
2027-05-22 León
2027-05-27 Rimini
2027-05-28 Riga
2027-06-10 Hong Kong (championnats du monde)`;

  const slug = (city) => city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const events = Object.freeze(
    EVENTS.trim().split("\n").map((line) => {
      const start = line.slice(0, 10);
      const city = line.slice(11);
      return Object.freeze({ id: `${start}-${slug(city)}`, city, start });
    }),
  );
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

  window.LuxaHyroxEvents = Object.freeze({
    all: events,
    // Course choisie, ou null si elle est inconnue ou non précisée.
    find: (id) => events.find((event) => event.id === id) ?? null,
    // Courses déjà commencées ce jour-là (« AAAA-MM-JJ »), la plus récente d'abord.
    startedBy: (todayISO) => events.filter(({ start }) => start <= todayISO).reverse(),
    // « Maastricht, septembre 2026 » : les sources diffèrent parfois d'un jour.
    labelOf: ({ city, start }) => `${city}, ${month.format(new Date(`${start}T00:00:00Z`))}`,
  });
})();
