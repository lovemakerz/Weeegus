(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WeeegusRadioCatalog = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GENRES = Object.freeze([
    'rock', 'metal', 'pop', 'electronic', 'synthwave', 'chill', 'lounge', 'sexy', 'love',
    'jazz', 'classical', 'hiphop', 'country', 'gaming', 'retro-gaming', 'anime-manga', 'k-pop', 'eighties-nineties',
    'ambient', 'blues', 'reggae', 'soul', 'world', 'folk', 'soundtrack', 'relaxation', 'other',
  ]);

  const VERIFIED_AT = '2026-07-24';

  function station({ featured = false, ...entry }) {
    return Object.freeze({ ...entry, commercialFree: true, featured, verifiedAt: VERIFIED_AT });
  }

  function soma(id, name, genres, color, featured = false) {
    return station({
      id: `somafm-${id}`, name, provider: 'SomaFM',
      streamUrl: `https://somafm.com/m3u/${id}.m3u`, metadataUrl: `https://somafm.com/songs/${id}.json`,
      website: `https://somafm.com/${id}/`, genres, color, featured,
    });
  }

  function rainwave(id, name, streamName, genres, color, featured = false) {
    return station({
      id: `rainwave-${id}`, name, provider: 'Rainwave',
      streamUrl: `https://allrelays.rainwave.cc/${streamName}.mp3`, website: 'https://rainwave.cc/',
      genres, color, featured,
    });
  }

  function radioParadise(id, name, streamName, genres, color, featured = false) {
    return station({
      id: `radio-paradise-${id}`, name, provider: 'Radio Paradise',
      streamUrl: `https://stream.radioparadise.com/${streamName}-320`, website: 'https://radioparadise.com/listen/stream-links',
      genres, color, featured,
    });
  }

  function youRadio(network, id, name, streamUrl, genres, color, website, featured = false) {
    return station({
      id: `${network}-${id}`, name, provider: network, streamUrl, website, genres, color, featured,
    });
  }

  function country(id, name, genres = ['country'], featured = false) {
    return youRadio('country-radio', id, name, `https://drive.uber.radio/uber/${id}/icecast.audio`, genres, '#d79a52', 'https://countrymusicradio.world/', featured);
  }

  function jazz(id, name, genres = ['jazz', 'lounge'], featured = false) {
    return youRadio('just-jazz', id, name, `https://drive.uber.radio/uber/${id}/icecast.audio`, genres, '#d7b36a', 'https://justjazz.radio/', featured);
  }

  function classical(id, name, genres = ['classical', 'relaxation'], featured = false) {
    return youRadio('classical-radio', id, name, `https://drive.uber.radio/uber/${id}/icecast.audio`, genres, '#9e8fd9', 'https://classicalradio.world/', featured);
  }

  function rockWorld(id, name, genres = ['rock'], featured = false) {
    return youRadio('rock-the-world', id, name, `https://drive.uber.radio/uber/${id}/icecast.audio`, genres, '#e45d62', 'https://rockradio.world/', featured);
  }

  function love(id, name, genres = ['love', 'sexy', 'lounge'], featured = false) {
    return youRadio('love-radio', id, name, `https://drive.uber.radio/uber/${id}/icecast.audio`, genres, '#f071a7', 'https://loveradio.love/', featured);
  }

  function positivity(id, name, genres, color = '#7ac9ba', featured = false, host = 'https://streaming.positivity.radio/pr/') {
    return youRadio('positivity-radio', id, name, `${host}${id}/icecast.audio`, genres, color, 'https://positivity.radio/', featured);
  }

  function nightride(id, name, genres, color, featured = false) {
    return youRadio('nightride-fm', id, name, `https://stream.nightride.fm/${id}.mp3`, genres, color, 'https://nightride.fm/', featured);
  }

  function kpop(id, name, streamUrl, website, color, featured = false, genres = ['k-pop', 'pop']) {
    return station({ id: `kpop-${id}`, name, provider: 'K-pop Radio', streamUrl, website, genres, color, featured });
  }

  const STATIONS = Object.freeze([
    soma('groovesalad', 'Groove Salad', ['chill', 'electronic', 'ambient', 'lounge', 'relaxation'], '#78dcca', true),
    soma('gsclassic', 'Groove Salad Classic', ['chill', 'electronic', 'ambient', 'lounge', 'relaxation'], '#66cdbb'),
    soma('groovesalad2', 'Groove Salad 2', ['chill', 'electronic', 'ambient', 'lounge', 'relaxation'], '#58bfae'),
    soma('dronezone', 'Drone Zone', ['ambient', 'chill', 'electronic', 'relaxation'], '#7285d8', true),
    soma('dz2', 'Drone Zone 2', ['ambient', 'chill', 'electronic', 'relaxation'], '#6575c9'),
    soma('deepspaceone', 'Deep Space One', ['ambient', 'electronic', 'gaming', 'soundtrack', 'relaxation'], '#6877ff'),
    soma('spacestation', 'Space Station Soma', ['ambient', 'chill', 'electronic', 'gaming', 'soundtrack'], '#827cff'),
    soma('synphaera', 'Synphaera Radio', ['ambient', 'electronic', 'synthwave', 'gaming'], '#7a6ee8'),
    soma('darkzone', 'The Dark Zone', ['ambient', 'electronic', 'gaming', 'soundtrack', 'other'], '#754da6'),
    soma('missioncontrol', 'Mission Control', ['ambient', 'gaming', 'soundtrack', 'other'], '#5b9ee8'),
    soma('defcon', 'DEF CON Radio', ['electronic', 'gaming', 'synthwave', 'metal'], '#56e890', true),
    soma('beatblender', 'Beat Blender', ['electronic', 'hiphop', 'chill', 'lounge', 'sexy'], '#4ed2b4'),
    soma('thetrip', 'The Trip', ['electronic', 'synthwave', 'gaming'], '#d454ff'),
    soma('fluid', 'Fluid', ['hiphop', 'chill', 'electronic', 'lounge', 'sexy'], '#4bc6df'),
    soma('cliqhop', 'cliqhop idm', ['electronic', 'hiphop', 'synthwave', 'gaming'], '#66c8ff'),
    soma('vaporwaves', 'Vaporwaves', ['synthwave', 'electronic', 'eighties-nineties', 'retro-gaming'], '#ed72e8', true),
    soma('dubstep', 'Dub Step Beyond', ['electronic', 'gaming', 'reggae', 'other'], '#a76dff'),
    soma('poptron', 'PopTron', ['pop', 'electronic', 'synthwave'], '#ff6fc7'),
    soma('indiepop', 'Indie Pop Rocks!', ['pop', 'rock', 'other'], '#ff78b8', true),
    soma('digitalis', 'Digitalis', ['pop', 'rock', 'electronic', 'other'], '#de6ea5'),
    soma('u80s', 'Underground 80s', ['synthwave', 'eighties-nineties', 'pop', 'retro-gaming'], '#fd6ee5', true),
    soma('seventies', 'Left Coast 70s', ['rock', 'pop', 'eighties-nineties', 'lounge'], '#f19b5d'),
    soma('folkfwd', 'Folk Forward', ['country', 'folk', 'pop', 'other'], '#d7a65c'),
    soma('bootliquor', 'Boot Liquor', ['country', 'folk', 'rock', 'other'], '#e5a24c', true),
    soma('thistle', 'ThistleRadio', ['country', 'folk', 'world', 'classical'], '#8dc46a'),
    soma('metal', 'Metal Detector', ['metal', 'rock', 'gaming'], '#e84b4b', true),
    soma('doomed', 'Doomed', ['metal', 'rock', 'ambient', 'soundtrack'], '#a94856'),
    soma('sonicuniverse', 'Sonic Universe', ['jazz', 'other', 'electronic', 'world'], '#f0c96b', true),
    soma('illstreet', 'Illinois Street Lounge', ['jazz', 'eighties-nineties', 'lounge', 'sexy', 'other'], '#d8ac64'),
    soma('secretagent', 'Secret Agent', ['jazz', 'ambient', 'lounge', 'sexy', 'soundtrack'], '#b9c47a'),
    soma('lush', 'Lush', ['pop', 'chill', 'jazz', 'lounge', 'sexy', 'love'], '#e78fc8'),
    soma('covers', 'Covers', ['rock', 'pop', 'eighties-nineties'], '#dd7f8d'),
    soma('bossa', 'Bossa Beyond', ['jazz', 'chill', 'lounge', 'sexy', 'world'], '#e5bd70'),
    soma('chillits', 'Chillits Radio', ['chill', 'ambient', 'lounge', 'relaxation', 'other'], '#76c7c4'),
    soma('7soul', 'Seven Inch Soul', ['hiphop', 'jazz', 'soul', 'eighties-nineties'], '#d98e57'),
    soma('insound', 'The In-Sound', ['eighties-nineties', 'rock', 'pop', 'lounge'], '#e27070'),
    soma('suburbsofgoa', 'Suburbs of Goa', ['electronic', 'chill', 'world', 'lounge'], '#e89052'),
    soma('reggae', 'Heavyweight Reggae', ['reggae', 'hiphop', 'chill', 'world'], '#7fcb63'),
    station({
      // Identifiant historique conservé ; le canal SomaFM officiel s'appelle désormais tikitime.
      id: 'somafm-tiki', name: 'Tiki Time', provider: 'SomaFM',
      streamUrl: 'https://somafm.com/m3u/tikitime.m3u', metadataUrl: 'https://somafm.com/songs/tikitime.json',
      website: 'https://somafm.com/tikitime/', genres: ['lounge', 'world', 'jazz', 'sexy'], color: '#efb45f',
    }),
    soma('brfm', 'Black Rock FM', ['electronic', 'rock', 'world', 'other'], '#ec6d61'),
    soma('n5md', 'n5MD Radio', ['ambient', 'electronic', 'rock', 'soundtrack', 'other'], '#718bd9'),

    rainwave('all', 'All Game Music', 'all', ['gaming', 'retro-gaming', 'anime-manga', 'soundtrack', 'other'], '#60a7ff', true),
    rainwave('game', 'Game Music', 'game', ['gaming', 'retro-gaming', 'anime-manga', 'soundtrack'], '#4d96ff'),
    rainwave('ocremix', 'OC ReMix', 'ocremix', ['gaming', 'retro-gaming', 'anime-manga', 'electronic', 'soundtrack'], '#8d74ff', true),
    rainwave('covers', 'Video Game Covers', 'covers', ['gaming', 'retro-gaming', 'anime-manga', 'rock', 'soundtrack'], '#cf6dff'),
    rainwave('chiptune', 'Chiptune', 'chiptune', ['retro-gaming', 'gaming', 'anime-manga', 'synthwave', 'electronic'], '#ff6ed7', true),

    station({ id: 'anime-listen-moe', name: 'LISTEN.moe', provider: 'LISTEN.moe', streamUrl: 'https://listen.moe/fallback', website: 'https://listen.moe/', genres: ['anime-manga', 'pop', 'electronic', 'soundtrack'], color: '#ff5f9e', featured: true }),
    station({ id: 'anime-gensokyo-radio', name: 'Gensokyo Radio', provider: 'Gensokyo Radio', streamUrl: 'https://stream.gensokyoradio.net/GensokyoRadio-original.m3u', website: 'https://www.gensokyoradio.net/', genres: ['anime-manga', 'gaming', 'soundtrack', 'electronic'], color: '#f05f8f', featured: true }),
    station({ id: 'anime-animeradio-de', name: 'AnimeRadio.de', provider: 'AnimeRadio.de', streamUrl: 'https://www.animeradio.de/streams/hd.m3u', website: 'https://www.animeradio.de/', genres: ['anime-manga', 'pop', 'rock', 'soundtrack'], color: '#ef728a' }),
    station({ id: 'anime-laut-fm', name: 'Anime', provider: 'laut.fm', streamUrl: 'https://stream.laut.fm/anime', website: 'https://laut.fm/anime', genres: ['anime-manga', 'pop', 'rock', 'soundtrack'], color: '#ff7268' }),
    station({ id: 'anime-kawaii', name: 'Kawaii Anime Radio', provider: 'Kawaii Anime Radio', streamUrl: 'https://azura12.instainternet.com/radio/8030/radio.mp3', website: 'https://kwii.xyz/', genres: ['anime-manga', 'pop', 'electronic', 'soundtrack'], color: '#ff71c8', featured: true }),
    station({ id: 'anime-animecol', name: 'Animecol Radio', provider: 'Animecol', streamUrl: 'https://stream.zeno.fm/eg9unacxc6quv', website: 'https://www.expresolatinolive.com/', genres: ['anime-manga', 'pop', 'world', 'soundtrack'], color: '#e86cca' }),
    station({ id: 'anime-nexus', name: 'Radio Anime Nexus', provider: 'Anime Nexus', streamUrl: 'https://cast.animenexusla.com/radio/8000/animenexus', website: 'https://www.animenexusla.com/', genres: ['anime-manga', 'pop', 'rock', 'soundtrack'], color: '#b86cff', featured: true }),
    station({ id: 'anime-shopen', name: 'Shopen Anime Radio', provider: 'Shopen', streamUrl: 'https://s97.radiolize.com:8040/radio.mp3', website: 'https://shopen.pk/', genres: ['anime-manga', 'pop', 'electronic', 'soundtrack'], color: '#9d74ff' }),
    station({ id: 'anime-fan-world', name: 'Fan World Anime Radio', provider: 'Fan World', streamUrl: 'https://stream.miradio.in/proxy/fanworld/stream', website: 'https://fanworldanime.activoforo.com/', genres: ['anime-manga', 'pop', 'gaming', 'soundtrack'], color: '#7b8dff' }),
    station({ id: 'anime-radio-amc', name: 'Radio AMC', provider: 'Radio AMC', streamUrl: 'https://radioamc.com.br/stream/amc', website: 'https://radioamc.com.br/', genres: ['anime-manga', 'pop', 'rock', 'world'], color: '#58a7ff' }),
    station({ id: 'anime-radio-animati', name: 'Radio Animati', provider: 'Radio Animati', streamUrl: 'https://stream.radioanimati.it/rasite', website: 'https://www.radioanimati.it/', genres: ['anime-manga', 'pop', 'soundtrack', 'world'], color: '#48c4ea' }),
    station({ id: 'anime-ronin-radio', name: 'Ronin Radio', provider: 'Ronin Radio', streamUrl: 'https://s3.radio.co/sff133d65b/listen', website: 'https://streamurl.link/radio/86638', genres: ['anime-manga', 'rock', 'electronic', 'soundtrack'], color: '#42d3bf' }),
    station({ id: 'anime-razzees', name: "Razzee's", provider: "Razzee's", streamUrl: 'https://servidor13.brlogic.com:7496/live', website: 'https://razzee.shop/', genres: ['anime-manga', 'pop', 'world', 'soundtrack'], color: '#60dc91' }),
    station({ id: 'anime-music-you-can-see', name: 'Music You Can See', provider: 'West Loves East Radio', streamUrl: 'https://cheetah.streemlion.com:2320', website: 'https://www.westloveseastradio.net/mucs', genres: ['anime-manga', 'pop', 'world', 'soundtrack'], color: '#99db58' }),
    station({ id: 'anime-generikids', name: 'Generikids', provider: 'Generikids', streamUrl: 'https://listen.radioking.com/radio/497599/stream/554719', website: 'https://www.generikids.fr/', genres: ['anime-manga', 'pop', 'soundtrack', 'other'], color: '#e4c44f' }),
    station({ id: 'anime-r-a-dio', name: 'R/a/dio', provider: 'R/a/dio', streamUrl: 'https://relay0.r-a-d.io/main.mp3', website: 'https://r-a-d.io/', genres: ['anime-manga', 'pop', 'electronic', 'soundtrack'], color: '#ff9b58', featured: true }),

    kpop('anime-fm', 'Anime FM', 'https://animefm.stream.laut.fm/animefm', 'https://radiostream.novawap.com/', '#ff6fa8', false, ['k-pop', 'anime-manga', 'jazz']),
    kpop('kpophits', 'Kpophits', 'https://kpophits.stream.laut.fm/kpophits', 'https://radiostream.novawap.com/', '#ff5fa2', true),
    kpop('onlyhit', 'OnlyHit K-Pop', 'https://kpop.onlyhit.us/play', 'https://onlyhit.us/', '#ff6680', true, ['k-pop', 'pop', 'hiphop']),
    // Identifiant MBC conservé afin de préserver les favoris malgré le remplacement de la station.
    kpop('mbc-mini', 'Hotmix K-Pop', 'https://streaming.hotmixradio.fr/hotmix-k-pop-en-mp3', 'https://hotmixradio.com/fr/radios', '#ff7896', false, ['k-pop', 'pop', 'electronic']),
    kpop('sbs-popasia', 'SBS PopAsia', 'https://sbs-ice.streamguys1.com/sbs-popasia-sbs-web', 'https://www.sbs.com.au/popasia/', '#f06fba', false, ['k-pop', 'pop', 'world']),
    kpop('madmix', 'Kpop', 'https://mml2.prostream.se/listen/kpop/radio.mp3', 'https://madmix.se/', '#e85dff', false, ['k-pop', 'pop', 'electronic']),
    kpop('rmf', 'RMF K-Pop', 'https://rs8-krk2-cyfronet.rmfstream.pl/GAMEMUSIC', 'https://www.rmfon.pl/stacja/k-pop', '#ff668f', false, ['k-pop', 'pop', 'gaming']),
    kpop('exclusively-bts', 'Exclusively BTS', 'https://nl4.mystreaming.net/er/bts/icecast.audio', 'https://play.exclusive.radio/', '#b96cff', true, ['k-pop', 'pop', 'love']),
    kpop('0n-kpop-mp3', '0 N K-Pop on Radio', 'https://0n-kpop.radionetz.de/0n-kpop.mp3', 'https://www.0nradio.com/', '#ff9d58', false, ['k-pop', 'pop', 'world']),
    kpop('only-hits', 'Only Hits K-Pop', 'https://cdn.onlyhitsradio.net/kpop', 'https://onlyhit.us/radio/kpop', '#ff719b', true, ['k-pop', 'pop', 'world']),
    // Identifiant historique conservé afin de préserver les favoris et l’historique des utilisateurs.
    kpop('europa-plus', 'ENERGY K-Pop', 'https://frontend.streamonkey.net/energy-kpop/stream/mp3?aggregator=Shorty', 'https://www.energy.de/streams/k-pop', '#ff4d67', false, ['k-pop', 'pop', 'electronic']),
    kpop('cinz', 'CINZ NET Radio', 'https://stream.zeno.fm/6cyjqwlkz4ptv?nocache=1', 'https://cinz.net/listen-in/', '#54d9df', false, ['k-pop', 'pop', 'electronic']),
    kpop('raute-musik', 'RauteMusik K-POP', 'https://streams.rautemusik.fm/k-pop/mp3-192?ref=radiobrowser', 'https://rm.fm/k-pop', '#ff75b5', true, ['k-pop', 'pop', 'world']),
    kpop('juka', 'Juka Radio Kpop', 'https://juka-kpop.stream.laut.fm/juka-kpop?t302=2021-04-01_09-03-35&uuid=6aa06ca0-9a01-407d-91af-155d24c5c405', 'https://juka-radio.de/', '#d86cff', false, ['k-pop', 'pop', 'love']),
    kpop('dfm', 'DFM K-POP', 'https://dfm-kpop.hostingradio.ru/kpop96.aacp', 'https://dfm.ru/', '#ff648d', false, ['k-pop', 'pop', 'electronic']),
    kpop('i-love-music', 'I Love Music - I K-POP', 'https://ilm.stream35.radiohost.de/ilm-ilovekpop_mp3-192?upd-meta&upd-scheme=https', 'https://ilovemusic.de/', '#ff79a8', false, ['k-pop', 'pop', 'love']),
    kpop('saranghae', 'Radio Saranghae', 'https://vm65162.streamerr.co/listen/radiosaranghae/radio.mp3', 'https://app.megazone.fm/', '#f36a9e', false, ['k-pop', 'pop', 'love']),
    kpop('hit-fm', 'HIT FM K-Pop Hits', 'https://radio3.dixi.md/listen/kpop_hits/kpop_hits.aac', 'https://hitfm.md/', '#ffb15b', false, ['k-pop', 'pop', 'world']),
    kpop('world-music', 'World Music Radio - K-Pop', 'https://streaming.exclusive.radio/er/kpop/icecast.audio', 'https://play.you.radio/station/259', '#8e74ff', false, ['k-pop', 'pop', 'world']),
    kpop('tiktok-hits', 'TikTok Hits', 'https://tiktokhits.funstream.net/listen/tiktokhits/radio.aac', 'https://radiostream.novawap.com/', '#ff6e7b', false, ['k-pop', 'pop', 'electronic']),

    radioParadise('main', 'Main Mix', 'aac', ['rock', 'pop', 'country', 'world', 'other'], '#ff7e62', true),
    radioParadise('mellow', 'Mellow Mix', 'mellow', ['chill', 'pop', 'country', 'jazz', 'lounge', 'love'], '#e8a875'),
    station({
      // Identifiant historique Radio Paradise conservé pour ne pas perdre favoris et historique.
      id: 'radio-paradise-rock', name: 'Album Radio Rock', provider: 'laut.fm',
      streamUrl: 'https://stream.laut.fm/album-radio-rock', website: 'https://laut.fm/album-radio-rock',
      genres: ['rock', 'metal', 'eighties-nineties'], color: '#ed5e58', featured: true,
    }),
    radioParadise('global', 'Global Mix', 'eclectic', ['world', 'jazz', 'classical', 'hiphop', 'folk'], '#72c09c'),
    radioParadise('beyond', 'Beyond Mix', 'beyond', ['ambient', 'classical', 'electronic', 'soundtrack', 'other'], '#777be6'),

    station({
      id: 'cotn-radio', name: 'COTN Radio', provider: 'COTN Radio',
      streamUrl: 'https://streaming.smartradio.ch:8510/stream', website: 'https://cotnradio.com/',
      genres: ['lounge', 'chill', 'ambient', 'sexy', 'jazz', 'soul', 'relaxation'], color: '#bd6ce8', featured: true,
    }),

    nightride('nightride', 'Nightride FM', ['synthwave', 'electronic', 'gaming', 'retro-gaming'], '#fc4ca4', true),
    nightride('chillsynth', 'Chillsynth FM', ['synthwave', 'chill', 'electronic', 'gaming', 'retro-gaming', 'lounge'], '#58d3df'),
    nightride('datawave', 'Datawave FM', ['synthwave', 'electronic', 'gaming', 'retro-gaming'], '#65a6ff'),
    nightride('spacesynth', 'Spacesynth FM', ['synthwave', 'electronic', 'gaming', 'retro-gaming', 'soundtrack'], '#8a7dff'),
    nightride('darksynth', 'Darksynth FM', ['synthwave', 'electronic', 'metal', 'gaming', 'retro-gaming'], '#e74f78'),
    nightride('horrorsynth', 'Horrorsynth FM', ['synthwave', 'electronic', 'metal', 'gaming', 'soundtrack'], '#b64fbe'),
    nightride('ebsm', 'EBSM', ['electronic', 'metal', 'gaming', 'other'], '#df5e5e'),

    country('cmr20scountry', "20's Country", ['country', 'pop'], true),
    country('cmr10scountry', "2010's Country", ['country', 'pop']),
    country('cmr00scountry', "2000's Country", ['country', 'pop']),
    country('cmr90scountry', "90's Country", ['country', 'eighties-nineties']),
    country('cmr80scountry', "80's Country", ['country', 'eighties-nineties']),
    country('cmr70scountry', "70's Country", ['country', 'eighties-nineties']),
    country('cmr60scountry', "60's Country", ['country', 'folk']),
    country('cmr50scountry', "50's Country", ['country', 'folk']),
    country('cmrtodayscountry', "Today's Country", ['country', 'pop'], true),
    country('cmralabama', 'Alabama', ['country', 'rock']),
    country('cmrbigandrich', 'Big & Rich', ['country', 'rock']),
    country('cmrbillmonroe', 'Bill Monroe', ['country', 'folk']),
    country('cmrblakeshelton', 'Blake Shelton', ['country', 'pop']),
    country('cmrbobwills', 'Bob Wills', ['country', 'jazz', 'folk']),
    country('cmrbobbybare', 'Bobby Bare', ['country', 'folk']),
    country('cmrbradpaisley', 'Brad Paisley', ['country', 'rock']),
    country('cmrbrantleygilbert', 'Brantley Gilbert', ['country', 'rock']),
    country('cmrbrooksanddunn', 'Brooks & Dunn', ['country', 'rock']),
    country('cmrbrothersosbourne', 'Brothers Osborne', ['country', 'rock']),
    country('cmrbuckowens', 'Buck Owens', ['country', 'folk']),

    jazz('jjraljarreau', 'Al Jarreau', ['jazz', 'soul', 'lounge', 'sexy'], true),
    jazz('jjramywinehouse', 'Amy Winehouse', ['jazz', 'soul', 'pop', 'sexy']),
    jazz('jjrarttatum', 'Art Tatum', ['jazz', 'classical', 'lounge']),
    jazz('jjrbennygoodman', 'Benny Goodman', ['jazz', 'eighties-nineties', 'lounge']),
    jazz('jjrbessiesmith', 'Bessie Smith', ['jazz', 'blues', 'soul']),
    jazz('jjrbillevans', 'Bill Evans', ['jazz', 'lounge', 'relaxation']),
    jazz('jjrbillieholiday', 'Billie Holiday', ['jazz', 'blues', 'love', 'sexy']),
    jazz('jjrbuddyrich', 'Buddy Rich', ['jazz', 'lounge']),
    jazz('jjrcharlesmingus', 'Charles Mingus', ['jazz', 'other']),
    jazz('jjrcharlieparker', 'Charlie Parker', ['jazz', 'lounge']),
    jazz('jjrchetbaker', 'Chet Baker', ['jazz', 'love', 'lounge', 'sexy']),
    jazz('jjrcountbasie', 'Count Basie', ['jazz', 'lounge']),
    jazz('jjrdavebrubeck', 'Dave Brubeck', ['jazz', 'lounge', 'relaxation']),
    jazz('jjrdianakrall', 'Diana Krall', ['jazz', 'love', 'lounge', 'sexy']),
    jazz('jjrdinahwashington', 'Dinah Washington', ['jazz', 'blues', 'soul', 'love']),
    jazz('jjrdizzygillespie', 'Dizzy Gillespie', ['jazz', 'world']),
    jazz('jjrdjangoreinhardt', 'Django Reinhardt', ['jazz', 'world', 'folk']),
    jazz('jjrdukeellington', 'Duke Ellington', ['jazz', 'lounge']),
    jazz('jjrellafitzgerald', 'Ella Fitzgerald', ['jazz', 'love', 'lounge', 'sexy'], true),
    jazz('jjrfatswaller', 'Fats Waller', ['jazz', 'soul', 'lounge']),

    classical('crandrerieu', 'André Rieu', ['classical', 'love', 'relaxation'], true),
    classical('crandreabocelli', 'Andrea Bocelli', ['classical', 'love', 'relaxation']),
    classical('crandressegovia', 'Andrés Segovia', ['classical', 'world', 'relaxation']),
    classical('crarturotoscanini', 'Arturo Toscanini'),
    classical('crbavarianradioorchestra', 'Bavarian Radio Symphony Orchestra', ['classical', 'soundtrack', 'relaxation']),
    classical('crbeethoven', 'Beethoven', ['classical', 'soundtrack', 'relaxation'], true),
    classical('crberlinphilharmonic', 'Berlin Philharmonic', ['classical', 'soundtrack', 'relaxation']),
    classical('crbrahms', 'Brahms'),
    classical('crbrynterfel', 'Bryn Terfel', ['classical', 'love']),
    classical('crcalm', 'Classical Calm', ['classical', 'chill', 'relaxation', 'lounge']),
    classical('crchicagosymphonyorchestra', 'Chicago Symphony Orchestra', ['classical', 'soundtrack']),
    classical('crchopin', 'Chopin', ['classical', 'love', 'relaxation', 'sexy'], true),
    classical('crclevelandorchestra', 'Cleveland Orchestra', ['classical', 'soundtrack']),
    classical('crjoansutherland', 'Dame Joan Sutherland', ['classical', 'love']),
    classical('crkiritekanawa', 'Dame Kiri Te Kanawa', ['classical', 'love']),
    classical('crdebussy', 'Debussy', ['classical', 'ambient', 'relaxation', 'sexy']),
    classical('cressentialclassics', 'Essential Classics', ['classical', 'relaxation']),
    classical('crhandel', 'Handel', ['classical', 'soundtrack']),
    classical('crherbertvonkarajan', 'Herbert von Karajan', ['classical', 'soundtrack']),
    classical('crjacquelinedurpre', 'Jacqueline Du Pré', ['classical', 'love', 'relaxation']),

    rockWorld('rtwalt', 'Alt Rock', ['rock', 'pop'], true),
    rockWorld('rtwblues', 'Blues Rock', ['rock', 'blues', 'soul']),
    rockWorld('rtwclassics', 'Classic Rock', ['rock', 'eighties-nineties']),
    rockWorld('rtwcountry', 'Country Rock', ['rock', 'country']),
    rockWorld('rtwheavymetal', 'Heavy Metal', ['rock', 'metal', 'gaming']),
    rockWorld('rtwprog', 'Prog Rock', ['rock', 'metal', 'gaming', 'soundtrack']),
    rockWorld('rtwpunk', 'Punk Rock', ['rock', 'metal', 'other']),
    rockWorld('rtwstadium', 'Stadium Rock', ['rock', 'metal', 'eighties-nineties']),

    youRadio('best-of', 'smooth-jazz', 'Smooth Jazz', 'https://drive.uber.radio/uber/jjrsmooth/icecast.audio', ['jazz', 'chill', 'lounge', 'sexy', 'relaxation'], '#d2ad70', 'https://you.radio/'),
    youRadio('best-of', 'blues', 'The Best of Blues', 'https://drive.uber.radio/uber/starboxblues/icecast.audio', ['blues', 'rock', 'soul'], '#587dc8', 'https://you.radio/', true),
    youRadio('best-of', 'easy', 'The Best of Easy', 'https://drive.uber.radio/uber/starboxeasy/icecast.audio', ['pop', 'chill', 'lounge', 'love', 'relaxation'], '#79b9a7', 'https://you.radio/'),
    youRadio('best-of', 'indie', 'The Best of Indie', 'https://drive.uber.radio/uber/starboxindie/icecast.audio', ['rock', 'pop', 'other'], '#9873d8', 'https://you.radio/'),
    youRadio('best-of', 'latin-party', 'Latin Party', 'https://live2.mystreaming.net/uber/latinparty/icecast.audio', ['world', 'pop', 'sexy'], '#ed765a', 'https://you.radio/'),
    youRadio('best-of', 'northern-soul', 'Northern Soul', 'https://drive.uber.radio/uber/starboxnorthernsoul/icecast.audio', ['soul', 'pop', 'eighties-nineties'], '#e39958', 'https://you.radio/'),
    youRadio('best-of', 'party', 'The Best of Party', 'https://streaming.exclusive.radio/er/party/icecast.audio', ['pop', 'electronic', 'soul'], '#ef648d', 'https://you.radio/'),
    youRadio('best-of', 'reggae', 'The Best of Reggae', 'https://drive.uber.radio/uber/starboxreggae/icecast.audio', ['reggae', 'world', 'soul'], '#75b86c', 'https://you.radio/', true),
    youRadio('best-of', 'reggaeton-classics', 'Reggaeton Classics', 'https://live2.mystreaming.net/uber/reggaetonclassics/icecast.audio', ['reggae', 'world', 'hiphop', 'sexy'], '#e57954', 'https://you.radio/'),
    youRadio('best-of', 'reggaeton-now', 'Reggaeton Now', 'https://live2.mystreaming.net/uber/reggaetonnow/icecast.audio', ['reggae', 'world', 'hiphop', 'sexy'], '#e56865', 'https://you.radio/'),
    youRadio('best-of', 'rnb', 'The Best of RnB', 'https://drive.uber.radio/uber/starboxrnb/icecast.audio', ['soul', 'hiphop', 'love', 'sexy'], '#b66cba', 'https://you.radio/'),
    youRadio('best-of', 'rock', 'The Best of Rock', 'https://drive.uber.radio/uber/starboxrock/icecast.audio', ['rock', 'pop'], '#de5d60', 'https://you.radio/'),
    youRadio('best-of', 'soul', 'The Best of Soul', 'https://drive.uber.radio/uber/starboxsoul/icecast.audio', ['soul', 'love', 'sexy'], '#cb7658', 'https://you.radio/', true),
    youRadio('best-of', 'today', "Today's Hits", 'https://streaming.exclusive.radio/er/chart/icecast.audio', ['pop', 'electronic'], '#ef698e', 'https://you.radio/'),

    love('lr2010s', "Love 2010's", ['love', 'sexy', 'pop']),
    love('lr2000s', "Love 2000's", ['love', 'sexy', 'pop']),
    love('lr1990s', "Love 90's", ['love', 'sexy', 'pop', 'eighties-nineties']),
    love('lr1980s', "Love 80's", ['love', 'sexy', 'pop', 'eighties-nineties']),
    love('lr1970s', "Love 70's", ['love', 'sexy', 'pop', 'eighties-nineties']),
    love('lr1960s', "Love 60's", ['love', 'sexy', 'pop', 'eighties-nineties']),
    love('lr1950s', "Love 50's", ['love', 'sexy', 'jazz', 'eighties-nineties']),
    love('lrbollywood', 'Bollywood Love Songs', ['love', 'sexy', 'world', 'pop']),
    love('lrbreakupsongs', 'Break Up Songs', ['love', 'pop', 'soul']),
    love('lrcantopop', 'Cantopop Love Songs', ['love', 'sexy', 'world', 'pop']),
    love('lrcountry', 'Country Love Songs', ['love', 'sexy', 'country', 'folk']),
    love('lrdatenight', 'Date Night', ['love', 'sexy', 'lounge', 'soul'], true),
    love('lrdisney', 'Disney Love Songs', ['love', 'pop', 'soundtrack']),
    love('lrfrenchlovesongs', 'French Love Songs', ['love', 'sexy', 'world', 'pop']),
    love('lrindieromance', 'Indie Romance', ['love', 'sexy', 'rock', 'pop']),
    love('lrjazz', 'Jazz Love Songs', ['love', 'sexy', 'jazz', 'lounge']),
    love('lrmandopop', 'Mandopop Love Songs', ['love', 'sexy', 'world', 'pop']),
    love('lrmovies', 'Movie Love Songs', ['love', 'sexy', 'soundtrack', 'pop']),
    love('lrreggae', 'Reggae Love Songs', ['love', 'sexy', 'reggae', 'world']),
    love('lrromance', 'Romance', ['love', 'sexy', 'lounge', 'pop'], true),
    love('lrromanticpiano', 'Romantic Piano', ['love', 'sexy', 'classical', 'relaxation']),
    love('lrtimeless', 'Timeless Love Songs', ['love', 'sexy', 'pop', 'eighties-nineties']),
    love('lrturkish', 'Turkish Love Songs', ['love', 'sexy', 'world']),
    love('lrwedding', 'Wedding Songs', ['love', 'pop', 'soul']),

    youRadio('greatest-hits', '1920s', "Greatest Hits 1920's", 'https://drive.uber.radio/uber/boomerang1920s/icecast.audio', ['jazz', 'eighties-nineties', 'other'], '#ddad68', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1930s', "Greatest Hits 1930's", 'https://drive.uber.radio/uber/boomerang1930s/icecast.audio', ['jazz', 'eighties-nineties', 'other'], '#dba267', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1940s', "Greatest Hits 1940's", 'https://drive.uber.radio/uber/boomerang1940s/icecast.audio', ['jazz', 'eighties-nineties', 'other'], '#d89367', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1950s', "Greatest Hits 1950's", 'https://drive.uber.radio/uber/boomerang1950s/icecast.audio', ['rock', 'pop', 'eighties-nineties'], '#d98467', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1960s', "Greatest Hits 1960's", 'https://drive.uber.radio/uber/boomerang1960s/icecast.audio', ['rock', 'pop', 'eighties-nineties', 'soul'], '#dc756c', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1970s', "Greatest Hits 1970's", 'https://drive.uber.radio/uber/boomerang1970s/icecast.audio', ['rock', 'pop', 'eighties-nineties', 'soul'], '#df6a79', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '1980s', "Greatest Hits 1980's", 'https://drive.uber.radio/uber/boomerang1980s/icecast.audio', ['rock', 'pop', 'synthwave', 'eighties-nineties'], '#df668b', 'https://greatesthits.radio/', true),
    youRadio('greatest-hits', '1990s', "Greatest Hits 1990's", 'https://drive.uber.radio/uber/boomerang1990s/icecast.audio', ['rock', 'pop', 'eighties-nineties'], '#d668a2', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '2000s', "Greatest Hits 2000's", 'https://drive.uber.radio/uber/boomerang2000s/icecast.audio', ['rock', 'pop'], '#c66ab5', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '2010s', "Greatest Hits 2010's", 'https://drive.uber.radio/uber/boomerang2010s/icecast.audio', ['rock', 'pop'], '#b66dcc', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '2020s', "Greatest Hits 2020's", 'https://drive.uber.radio/uber/boomerang2020s/icecast.audio', ['pop', 'electronic'], '#9e72dd', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', '789', "The 70's, 80's & 90's", 'https://drive.uber.radio/uber/ghr/icecast.audio', ['rock', 'pop', 'eighties-nineties'], '#e27789', 'https://greatesthits.radio/', true),
    youRadio('greatest-hits', 'country', 'Greatest Country Hits', 'https://drive.uber.radio/uber/starboxcountry/icecast.audio', ['country', 'pop'], '#d49a57', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', 'disco', 'Disco Hits', 'https://streaming.exclusive.radio/er/disco/icecast.audio', ['pop', 'soul', 'eighties-nineties', 'sexy'], '#ee6ab8', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', 'motown', 'Motown Hits', 'https://drive.uber.radio/uber/starboxmotown/icecast.audio', ['soul', 'pop', 'eighties-nineties', 'love'], '#dd735b', 'https://greatesthits.radio/'),
    youRadio('greatest-hits', 'softrock', 'Soft Rock Favourites', 'https://drive.uber.radio/uber/starboxsoftrock/icecast.audio', ['rock', 'pop', 'love', 'lounge'], '#d77a70', 'https://greatesthits.radio/'),

    positivity('goodnight', 'Positively Good Night', ['chill', 'lounge', 'love', 'relaxation', 'sexy'], '#7a7de8'),
    positivity('goodevening', 'Positively Good Evening', ['chill', 'lounge', 'love', 'relaxation', 'sexy'], '#9773df'),
    positivity('goodafternoon', 'Positively Good Afternoon', ['pop', 'lounge', 'love', 'relaxation'], '#d584a7'),
    positivity('goodmorning', 'Positively Good Morning', ['pop', 'lounge', 'relaxation'], '#e3a35f'),
    positivity('coffee', 'Positively Coffee & Chill', ['chill', 'lounge', 'jazz', 'sexy', 'relaxation'], '#b88362', true),
    positivity('posieasy', 'Positively Easy', ['pop', 'chill', 'lounge', 'love', 'relaxation'], '#d8b16e'),
    positivity('posisuccessful', 'Positively Focus', ['chill', 'ambient', 'lounge', 'relaxation'], '#62b5c9'),
    positivity('happy', 'Positively Happy', ['pop', 'soul', 'love'], '#f1b94e'),
    positivity('soothinginstrumental', 'Positively Instrumental', ['classical', 'ambient', 'soundtrack', 'relaxation'], '#70b8b0'),
    positivity('posilove', 'Positively Love', ['love', 'sexy', 'pop', 'lounge'], '#ee759f', true),
    positivity('posimeditation', 'Positively Meditation', ['ambient', 'world', 'relaxation'], '#8d78cf'),
    positivity('rock', 'Positively Rock', ['rock', 'pop'], '#e15d67'),
    positivity('sleepclassical', 'Positively Sleep Classical', ['classical', 'ambient', 'relaxation'], '#6d7fc5'),
    positivity('soundscapes', 'Positively Soundscapes', ['ambient', 'soundtrack', 'relaxation'], '#5999a8'),
    positivity('spa', 'Positively Spa', ['ambient', 'chill', 'lounge', 'world', 'relaxation'], '#58b59e'),
    positivity('positranquil', 'Positively Tranquil', ['ambient', 'chill', 'lounge', 'relaxation'], '#62a7bd'),
    positivity('vibrant', 'Positively Vibrant', ['pop', 'electronic', 'chill', 'lounge'], '#e779a1'),
    positivity('zen', 'Positively Zen', ['ambient', 'world', 'relaxation'], '#7f9c76'),
  ]);

  const MINIMUM_STATIONS_PER_GENRE = Object.freeze({
    rock: 20, pop: 20, electronic: 20, chill: 20, lounge: 20, sexy: 20, love: 20,
    jazz: 20, classical: 20, country: 20, 'eighties-nineties': 20, ambient: 20,
    relaxation: 20, 'anime-manga': 20, 'k-pop': 20,
  });

  const ids = new Set();
  const genreCounts = Object.fromEntries(GENRES.map((genre) => [genre, 0]));
  for (const entry of STATIONS) {
    if (ids.has(entry.id)) throw new Error(`Duplicate radio station id: ${entry.id}`);
    ids.add(entry.id);
    if (!entry.commercialFree) throw new Error(`Built-in radio station must be commercial-free: ${entry.name}`);
    for (const genre of entry.genres) {
      if (!GENRES.includes(genre)) throw new Error(`Unknown radio genre: ${genre}`);
      genreCounts[genre] += 1;
    }
  }
  for (const genre of GENRES) {
    const minimum = MINIMUM_STATIONS_PER_GENRE[genre] || 5;
    if (genreCounts[genre] < minimum) throw new Error(`Radio genre requires at least ${minimum} stations: ${genre}`);
  }

  return Object.freeze({
    GENRES,
    STATIONS,
    VERIFIED_AT,
    MINIMUM_STATIONS_PER_GENRE,
    genreCounts: Object.freeze(genreCounts),
  });
}));
