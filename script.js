const rasporedTipki = [
    ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P', 'Š', 'Đ'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Č', 'Ć', 'Ž'],
    ['ENTER', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', '⌫']
];

const SCORE_CONFIG = {
    hintKazne: { 1: 25, 2: 50, 3: 75 },
    poZelenom: 15,
    poZutom: 5,
    pragSivihZaKaznu: 3,
    kaznaZaSiva: 15,
    bonusPoRedu: [200, 160, 130, 100, 70, 50],
    bonusBezHintova: 40
};

const API_DAILY_URL = '/api/daily';

let trenutniMod = null; // null | 'infinite' | 'dnevni'
let rjecnik = [];
let opisiRijeci = {};
let tajnaRijecRaw = '';
let tajnaRijec = [];
let duljinaRijeci = 5;
let trenutniRed = 0;
let trenutniPokusaj = [];
let igraGotova = false;

let score = 0;
let maksHintova = 0;
let preostaliHintovi = 0;
let iskoristeniHintovi = new Set();
let rezultatPoslanZaDan = false;

const mainMeniEl = document.getElementById('main-meni');
const igraEkranEl = document.getElementById('igra-ekran');
const dnevniPanelEl = document.getElementById('dnevni-panel');
const mjesecniPanelEl = document.getElementById('mjesecni-panel');
const mjesecniNaslovEl = document.getElementById('mjesecni-naslov');
const mjesecnaListaEl = document.getElementById('mjesecna-lista');
const modOznakaEl = document.getElementById('mod-oznaka');
const novaIgraBtn = document.getElementById('nova-igra');
const nickInputEl = document.getElementById('dnevni-nick');
const dnevniStatusEl = document.getElementById('dnevni-status');
const ljestvicaListaEl = document.getElementById('ljestvica-lista');

function dohvatiDanasnjiDatum() {
    const sada = new Date();
    const y = sada.getFullYear();
    const m = String(sada.getMonth() + 1).padStart(2, '0');
    const d = String(sada.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function dohvatiTekuciMjesec() {
    return dohvatiDanasnjiDatum().slice(0, 7); // YYYY-MM
}

function odaberiDnevnuRijec(listaRijeci, datumStr) {
    let hash = 0;
    for (let i = 0; i < datumStr.length; i++) {
        hash = (hash * 31 + datumStr.charCodeAt(i)) >>> 0;
    }
    return listaRijeci[hash % listaRijeci.length];
}

function dohvatiPlayerId() {
    let id = localStorage.getItem('wordlecro_player_id');
    if (!id) {
        id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
        localStorage.setItem('wordlecro_player_id', id);
    }
    return id;
}

function dohvatiNadimak() {
    return (localStorage.getItem('wordlecro_nickname') || '').trim();
}

function spremiNadimak(noviNick) {
    const cisti = String(noviNick || '').trim().slice(0, 18);
    if (!cisti) {
        prikaziPoruku('Upiši nadimak prije spremanja.');
        return false;
    }
    localStorage.setItem('wordlecro_nickname', cisti);
    nickInputEl.value = cisti;
    nickInputEl.blur();
    prikaziPoruku(`Nadimak spremljen: ${cisti}`);
    return true;
}

function postaviVidljivostModa(mod) {
    trenutniMod = mod;
    if (mod === null) {
        mainMeniEl.classList.remove('skriveno');
        igraEkranEl.classList.add('skriveno');
        return;
    }

    mainMeniEl.classList.add('skriveno');
    igraEkranEl.classList.remove('skriveno');

    if (mod === 'infinite') {
        modOznakaEl.textContent = 'Mod: Infinite';
        dnevniPanelEl.classList.add('skriveno');
        novaIgraBtn.classList.remove('skriveno');
    } else if (mod === 'dnevni') {
        modOznakaEl.textContent = `Mod: Dnevni (${dohvatiDanasnjiDatum()})`;
        dnevniPanelEl.classList.remove('skriveno');
        novaIgraBtn.classList.add('skriveno');
        nickInputEl.value = dohvatiNadimak();
    }
}

async function dohvatiLjestvicu(dan) {
    ljestvicaListaEl.innerHTML = '<li>Učitavanje ljestvice...</li>';
    try {
        const res = await fetch(`${API_DAILY_URL}?day=${encodeURIComponent(dan)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const podaci = await res.json();

        if (!Array.isArray(podaci) || podaci.length === 0) {
            ljestvicaListaEl.innerHTML = '<li>Još nitko nije pristupio ni odigrao dnevni Wordle za ovaj dan.</li>';
            return;
        }

        ljestvicaListaEl.innerHTML = '';
        podaci.forEach((stavka, idx) => {
            const li = document.createElement('li');
            const ikona = stavka.won ? '✅' : '❌';
            li.innerHTML = `
                <span>#${idx + 1} <strong>${stavka.nickname}</strong> ${ikona} (${stavka.attempts}/6)</span>
                <span><strong>${stavka.score}</strong> bod.</span>
            `;
            ljestvicaListaEl.appendChild(li);
        });
    } catch (err) {
        ljestvicaListaEl.innerHTML = `<li>Greška pri dohvaćanju ljestvice (${err.message}).</li>`;
    }
}

function agregirajMjesecneRezultate(zapisi) {
    const mapa = new Map();

    zapisi.forEach((zapis) => {
        const ime = String(zapis.nickname || 'Igrac').trim();
        const kljuc = ime.toLowerCase();
        const bodovi = Number(zapis.score) || 0;

        if (!mapa.has(kljuc)) {
            mapa.set(kljuc, {
                nickname: ime,
                totalScore: 0,
                gamesPlayed: 0
            });
        }
        const stavka = mapa.get(kljuc);
        stavka.totalScore += bodovi;
        stavka.gamesPlayed += 1;
    });

    return [...mapa.values()].sort((a, b) => b.totalScore - a.totalScore || b.gamesPlayed - a.gamesPlayed);
}

async function dohvatiMjesecnuLjestvicu(mjesec = dohvatiTekuciMjesec()) {
    mjesecniPanelEl.classList.remove('skriveno');
    mjesecniNaslovEl.textContent = `Mjesečni poredak (${mjesec})`;
    mjesecnaListaEl.innerHTML = '<li>Učitavanje mjesečne ljestvice...</li>';

    try {
        const res = await fetch(`${API_DAILY_URL}?month=${encodeURIComponent(mjesec)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const podaci = await res.json();

        const rangLista = Array.isArray(podaci) && podaci.length > 0 && 'totalScore' in podaci[0]
            ? podaci
            : agregirajMjesecneRezultate(Array.isArray(podaci) ? podaci : []);

        if (rangLista.length === 0) {
            mjesecnaListaEl.innerHTML = '<li>Još nema zabilježenih rezultata za ovaj mjesec.</li>';
            return;
        }

        mjesecnaListaEl.innerHTML = '';
        rangLista.forEach((igrac, idx) => {
            const li = document.createElement('li');
            li.innerHTML = `
                <span>#${idx + 1} <strong>${igrac.nickname}</strong> (${igrac.gamesPlayed} dan.)</span>
                <span><strong>${igrac.totalScore}</strong> bod.</span>
            `;
            mjesecnaListaEl.appendChild(li);
        });
    } catch (err) {
        mjesecnaListaEl.innerHTML = `<li>Mjesečna ljestvica još nije dostupna na API-ju (${err.message}).</li>`;
    }
}

async function posaljiDnevniRezultat(won, pokusajaIskoristeno) {
    if (trenutniMod !== 'dnevni' || rezultatPoslanZaDan) return;

    const dan = dohvatiDanasnjiDatum();
    const playerId = dohvatiPlayerId();
    let nickname = dohvatiNadimak();

    if (!nickname) {
        nickname = `Igrac_${playerId.slice(0, 4)}`;
        localStorage.setItem('wordlecro_nickname', nickname);
        nickInputEl.value = nickname;
    }

    rezultatPoslanZaDan = true;
    localStorage.setItem(`wordlecro_daily_done_${dan}`, JSON.stringify({ score, attempts: pokusajaIskoristeno, won }));

    try {
        const res = await fetch(API_DAILY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                day: dan,
                playerId,
                nickname,
                score,
                attempts: pokusajaIskoristeno,
                won
            })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        dnevniStatusEl.textContent = `Rezultat (${score} bod.) spremljen za ${dan}.`;
        await dohvatiLjestvicu(dan);
    } catch (err) {
        rezultatPoslanZaDan = false;
        dnevniStatusEl.textContent = `Nije uspjelo slanje rezultata (${err.message}).`;
    }
}

async function pokreniInfiniteMod() {
    postaviVidljivostModa('infinite');
    if (rjecnik.length === 0) {
        await ucitajRjecnik(true);
    } else {
        pokreniNovuIgru();
    }
}

async function pokreniDnevniMod() {
    postaviVidljivostModa('dnevni');
    if (rjecnik.length === 0) {
        await ucitajRjecnik(false);
    }
    if (rjecnik.length === 0) return;

    const dan = dohvatiDanasnjiDatum();
    const dnevnaRijec = odaberiDnevnuRijec(rjecnik, dan);
    pokreniNovuIgru(dnevnaRijec);

    const vecOdigrano = localStorage.getItem(`wordlecro_daily_done_${dan}`);
    if (vecOdigrano) {
        const spremljeno = JSON.parse(vecOdigrano);
        score = typeof spremljeno.score === 'number' ? spremljeno.score : 0;
        rezultatPoslanZaDan = true;
        igraGotova = true;
        sinkronizirajHintove();
        osvjeziStatus();
        dnevniStatusEl.textContent = `Već si odigrao dnevni izazov (${dan}) — rezultat: ${score} bod.`;
        prikaziZavrsnuRijec('DANAŠNJA RIJEČ JE:', Boolean(spremljeno.won));
    } else {
        rezultatPoslanZaDan = false;
        dnevniStatusEl.textContent = `Današnji izazov (${dan}) je aktivan — rezultat se šalje na završetku.`;
    }

    await dohvatiLjestvicu(dan);
}

document.getElementById('btn-mod-infinite').addEventListener('click', pokreniInfiniteMod);
document.getElementById('btn-mod-dnevni').addEventListener('click', pokreniDnevniMod);
document.getElementById('btn-mjesecna-ljestvica').addEventListener('click', () => {
    const vecOtvoren = !mjesecniPanelEl.classList.contains('skriveno');
    if (vecOtvoren) {
        mjesecniPanelEl.classList.add('skriveno');
    } else {
        dohvatiMjesecnuLjestvicu(dohvatiTekuciMjesec());
    }
});
document.getElementById('btn-osvjezi-mjesecnu').addEventListener('click', () => {
    dohvatiMjesecnuLjestvicu(dohvatiTekuciMjesec());
});
document.getElementById('btn-spremi-nick').addEventListener('click', () => {
    spremiNadimak(nickInputEl.value);
});
nickInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        spremiNadimak(nickInputEl.value);
    }
});
document.getElementById('btn-osvjezi-ljestvicu').addEventListener('click', () => {
    dohvatiLjestvicu(dohvatiDanasnjiDatum());
});
document.getElementById('btn-nazad-meni').addEventListener('click', () => {
    igraGotova = true;
    postaviVidljivostModa(null);
});

function tokeniziraj(rijec) {
    return rijec.toUpperCase()
        .replace(/LJ/g, '1')
        .replace(/NJ/g, '2')
        .replace(/DŽ/g, '3')
        .split('');
}

function detokeniziraj(token) {
    if (token === '1') return 'LJ';
    if (token === '2') return 'NJ';
    if (token === '3') return 'DŽ';
    return token;
}

function izracunajMaksHintova(duljina) {
    if (duljina <= 4) return 1;
    if (duljina <= 6) return 2;
    return 3;
}

function pokusajSpojitiDigraf(slovo) {
    const zadnjiToken = trenutniPokusaj[trenutniPokusaj.length - 1];
    if (!zadnjiToken) return false;

    if (zadnjiToken === 'L' && slovo === 'J') {
        trenutniPokusaj[trenutniPokusaj.length - 1] = '1';
        azurirajPlocu();
        return true;
    }
    if (zadnjiToken === 'N' && slovo === 'J') {
        trenutniPokusaj[trenutniPokusaj.length - 1] = '2';
        azurirajPlocu();
        return true;
    }
    if (zadnjiToken === 'D' && slovo === 'Ž') {
        trenutniPokusaj[trenutniPokusaj.length - 1] = '3';
        azurirajPlocu();
        return true;
    }
    return false;
}

function izracunajBodoveZaRed(statusi, redIndex) {
    let delta = 0;
    let zelenih = 0;
    let zutih = 0;
    let sivih = 0;

    for (const s of statusi) {
        if (s === 'zeleno') zelenih++;
        else if (s === 'zuto') zutih++;
        else sivih++;
    }

    delta += zelenih * SCORE_CONFIG.poZelenom + zutih * SCORE_CONFIG.poZutom;

    if (sivih >= SCORE_CONFIG.pragSivihZaKaznu) {
        delta -= SCORE_CONFIG.kaznaZaSiva;
    }

    if (statusi.every(s => s === 'zeleno')) {
        delta += SCORE_CONFIG.bonusPoRedu[redIndex] ?? 50;
        if (iskoristeniHintovi.size === 0) {
            delta += SCORE_CONFIG.bonusBezHintova;
        }
    }

    promijeniScore(delta);
    return delta;
}

document.addEventListener('wordle:duljinaPromijenjena', (e) => {
    const novaDuljina = e.detail.duljina;
    maksHintova = izracunajMaksHintova(novaDuljina);
    preostaliHintovi = maksHintova;
    iskoristeniHintovi.clear();
    sinkronizirajHintove();
    osvjeziStatus();
});

function postaviDuljinuRijeci(novaDuljina) {
    duljinaRijeci = novaDuljina;
    document.dispatchEvent(new CustomEvent('wordle:duljinaPromijenjena', {
        detail: { duljina: novaDuljina }
    }));
}

function sinkronizirajHintove() {
    const gumbi = document.querySelectorAll('.hint-btn');
    gumbi.forEach((btn) => {
        const razina = Number(btn.dataset.hintLevel);
        const dozvoljenoPoDuljini = razina <= maksHintova;
        const vecIskoristen = iskoristeniHintovi.has(razina);

        btn.classList.toggle('zakljucan', !dozvoljenoPoDuljini);
        btn.classList.toggle('iskoristen', vecIskoristen);
        btn.disabled = !dozvoljenoPoDuljini || vecIskoristen || preostaliHintovi <= 0 || igraGotova;
    });
}

function osvjeziStatus() {
    document.getElementById('info').textContent = `Slova/tokena u riječi: ${duljinaRijeci}`;
    document.getElementById('brojac-hintova').textContent = `Hintovi: ${preostaliHintovi} / ${maksHintova}`;
    document.getElementById('score-vrijednost').textContent = score;
}

function promijeniScore(delta) {
    score = score + delta;
    osvjeziStatus();
}

function izmijesajNiz(niz) {
    const kopija = [...niz];
    for (let i = kopija.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [kopija[i], kopija[j]] = [kopija[j], kopija[i]];
    }
    if (kopija.length > 1 && kopija.every((val, idx) => val === niz[idx])) {
        [kopija[0], kopija[1]] = [kopija[1], kopija[0]];
    }
    return kopija;
}

function prikaziHint(razina) {
    if (igraGotova || rjecnik.length === 0) return;
    if (razina > maksHintova) return;
    if (iskoristeniHintovi.has(razina) || preostaliHintovi <= 0) return;

    iskoristeniHintovi.add(razina);
    preostaliHintovi--;
    promijeniScore(-SCORE_CONFIG.hintKazne[razina]);

    const hintIspis = document.getElementById('hint-ispis');
    let tekst = '';

    if (razina === 1) {
        const jedinstvenaSlova = [...new Set(tajnaRijec.map(detokeniziraj))].sort((a, b) =>
            a.localeCompare(b, 'hr')
        );
        tekst = `💡 Hint 1 (Slova u riječi): ${jedinstvenaSlova.join(', ')}`;
    } else if (razina === 2) {
        const opis = opisiRijeci[tajnaRijecRaw] || `Riječ od ${duljinaRijeci} slova/tokena.`;
        tekst = `💡 Hint 2 (Opis): ${opis}`;
    } else if (razina === 3) {
        const izmijesano = izmijesajNiz(tajnaRijec).map(detokeniziraj);
        tekst = `💡 Hint 3 (Izmiješana slova): ${izmijesano.join(' · ')}`;
    }

    hintIspis.textContent = tekst;
    sinkronizirajHintove();
    osvjeziStatus();
}

function prikaziZavrsnuRijec(porukaNaslov, jePobjeda) {
    const box = document.getElementById('zavrsna-rijec');
    const velikaRijec = tajnaRijec.map(detokeniziraj).join('');
    box.classList.remove('skriveno');
    box.style.borderColor = jePobjeda ? '#538d4e' : '#c94a4a';
    box.innerHTML = `
        <span>${porukaNaslov}</span>
        <span class="rijec-veliko">${velikaRijec}</span>
    `;
}

function sakrijZavrsnuRijec() {
    const box = document.getElementById('zavrsna-rijec');
    box.classList.add('skriveno');
    box.innerHTML = '';
}

function nacrtajTipkovnicu() {
    const tipkovnicaDiv = document.getElementById('tipkovnica');
    tipkovnicaDiv.innerHTML = '';

    rasporedTipki.forEach(red => {
        const redDiv = document.createElement('div');
        redDiv.className = 'tipka-red';
        red.forEach(tipka => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = tipka;
            btn.dataset.tipka = tipka;
            btn.onclick = () => obradiUnos(tipka);
            redDiv.appendChild(btn);
        });
        tipkovnicaDiv.appendChild(redDiv);
    });
}

function nacrtajPlocu(brojStupaca) {
    const ploca = document.getElementById('ploca');
    ploca.innerHTML = '';

    for (let i = 0; i < 6; i++) {
        const red = document.createElement('div');
        red.className = 'red';
        red.style.gridTemplateColumns = `repeat(${brojStupaca}, minmax(34px, 55px))`;

        for (let j = 0; j < brojStupaca; j++) {
            const polje = document.createElement('div');
            polje.className = 'polje';
            polje.id = `polje-${i}-${j}`;
            red.appendChild(polje);
        }
        ploca.appendChild(red);
    }
}

function prikaziPoruku(tekst) {
    const el = document.getElementById('poruka');
    el.textContent = tekst;
    clearTimeout(prikaziPoruku._timer);
    prikaziPoruku._timer = setTimeout(() => {
        el.textContent = '';
    }, 2800);
}

function azurirajPlocu() {
    for (let j = 0; j < duljinaRijeci; j++) {
        const polje = document.getElementById(`polje-${trenutniRed}-${j}`);
        polje.textContent = trenutniPokusaj[j] ? detokeniziraj(trenutniPokusaj[j]) : '';
    }
}

function obojiTipku(token, noviStatus) {
    const oznaka = detokeniziraj(token);
    const gumbi = document.querySelectorAll('#tipkovnica button');
    const prioritet = { sivo: 1, zuto: 2, zeleno: 3 };

    gumbi.forEach(btn => {
        const tipka = btn.dataset.tipka;
        const odgovara =
            tipka === oznaka ||
            (oznaka === 'LJ' && (tipka === 'L' || tipka === 'J')) ||
            (oznaka === 'NJ' && (tipka === 'N' || tipka === 'J')) ||
            (oznaka === 'DŽ' && (tipka === 'D' || tipka === 'Ž'));

        if (!odgovara) return;

        const trenutniStatus = btn.dataset.status;
        if (!trenutniStatus || prioritet[noviStatus] > prioritet[trenutniStatus]) {
            btn.dataset.status = noviStatus;
            btn.classList.remove('zeleno', 'zuto', 'sivo');
            btn.classList.add(noviStatus);
        }
    });
}

function obradiUnos(tipka) {
    if (igraGotova || rjecnik.length === 0) return;

    if (tipka === '⌫') {
        trenutniPokusaj.pop();
        azurirajPlocu();
        return;
    }

    if (tipka === 'ENTER') {
        if (trenutniPokusaj.length < duljinaRijeci) {
            prikaziPoruku(`Riječ mora imati ${duljinaRijeci} slova/tokena!`);
            return;
        }
        provjeriPokusaj();
        return;
    }

    if (pokusajSpojitiDigraf(tipka)) return;

    if (trenutniPokusaj.length < duljinaRijeci) {
        const token = tokeniziraj(tipka)[0];
        trenutniPokusaj.push(token);
        azurirajPlocu();
    }
}

function provjeriPokusaj() {
    const n = duljinaRijeci;
    const preostaloUTajni = [...tajnaRijec];
    const statusi = Array(n).fill('sivo');

    for (let i = 0; i < n; i++) {
        if (trenutniPokusaj[i] === preostaloUTajni[i]) {
            statusi[i] = 'zeleno';
            preostaloUTajni[i] = null;
        }
    }

    for (let i = 0; i < n; i++) {
        if (statusi[i] !== 'sivo') continue;

        const idx = preostaloUTajni.indexOf(trenutniPokusaj[i]);
        if (idx !== -1) {
            statusi[i] = 'zuto';
            preostaloUTajni[idx] = null;
        }
    }

    for (let i = 0; i < n; i++) {
        const polje = document.getElementById(`polje-${trenutniRed}-${i}`);
        polje.classList.remove('zeleno', 'zuto', 'sivo');
        polje.classList.add(statusi[i]);
        obojiTipku(trenutniPokusaj[i], statusi[i]);
    }

    const deltaBodova = izracunajBodoveZaRed(statusi, trenutniRed);
    const pokusajaIskoristeno = trenutniRed + 1;

    if (statusi.every(s => s === 'zeleno')) {
        igraGotova = true;
        sinkronizirajHintove();
        prikaziZavrsnuRijec(`BRAVO! POGODIO SI RIJEČ (+${deltaBodova} bodova):`, true);
        if (trenutniMod === 'dnevni') {
            posaljiDnevniRezultat(true, pokusajaIskoristeno);
        }
        return;
    }

    if (deltaBodova !== 0) {
        const znak = deltaBodova > 0 ? '+' : '';
        prikaziPoruku(`${znak}${deltaBodova} bodova`);
    }

    trenutniRed++;
    trenutniPokusaj = [];

    if (trenutniRed === 6) {
        igraGotova = true;
        sinkronizirajHintove();
        prikaziZavrsnuRijec('KRAJ IGRE! TRAŽENA RIJEČ JE:', false);
        if (trenutniMod === 'dnevni') {
            posaljiDnevniRezultat(false, 6);
        }
    }
}

function pokreniNovuIgru(zadanaRijec = null) {
    if (rjecnik.length === 0) {
        prikaziPoruku("Rječnik nije učitan. Provjeri rijeci.json i server.");
        return;
    }

    const odabrana = zadanaRijec || rjecnik[Math.floor(Math.random() * rjecnik.length)];
    tajnaRijecRaw = odabrana.toUpperCase();
    tajnaRijec = tokeniziraj(tajnaRijecRaw);

    if (trenutniMod === 'dnevni') {
        score = 0;
    }

    trenutniRed = 0;
    trenutniPokusaj = [];
    igraGotova = false;

    document.getElementById('poruka').textContent = '';
    document.getElementById('hint-ispis').textContent = '';
    sakrijZavrsnuRijec();

    nacrtajPlocu(tajnaRijec.length);
    nacrtajTipkovnicu();
    postaviDuljinuRijeci(tajnaRijec.length);
}

async function ucitajRjecnik(pokreniOdmah = true) {
    try {
        const [rijeciRes, opisiRes] = await Promise.all([
            fetch('rijeci.json'),
            fetch('opisi.json').catch(() => null)
        ]);

        if (!rijeciRes.ok) throw new Error(`HTTP ${rijeciRes.status}`);
        const podaci = await rijeciRes.json();
        if (!Array.isArray(podaci) || podaci.length === 0) {
            throw new Error('Prazan ili neispravan rijeci.json');
        }

        if (opisiRes && opisiRes.ok) {
            opisiRijeci = await opisiRes.json();
        }

        rjecnik = [...new Set(
            podaci
                .filter(r => typeof r === 'string' && r.trim().length > 0)
                .map(r => r.trim().toUpperCase())
        )];

        if (pokreniOdmah) {
            pokreniNovuIgru();
        }
    } catch (err) {
        rjecnik = [];
        document.getElementById('info').textContent = 'Greška pri učitavanju rječnika';
        prikaziPoruku(`Nije moguće učitati rijeci.json (${err.message}).`);
        sinkronizirajHintove();
    }
}

document.querySelectorAll('.hint-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        prikaziHint(Number(btn.dataset.hintLevel));
    });
});

document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey || igraGotova || trenutniMod === null) return;

    if (e.key === 'Enter') {
        e.preventDefault();
        obradiUnos('ENTER');
        return;
    }

    if (e.key === 'Backspace') {
        e.preventDefault();
        obradiUnos('⌫');
        return;
    }

    const slovo = e.key.toUpperCase();
    const dozvoljenaSlova = ['A','B','C','Č','Ć','D','Đ','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','Š','T','U','V','W','X','Y','Z','Ž'];

    if (!dozvoljenaSlova.includes(slovo)) return;

    obradiUnos(slovo);
});

novaIgraBtn.addEventListener('click', () => pokreniNovuIgru());