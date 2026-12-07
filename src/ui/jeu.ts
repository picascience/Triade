import { CATEGORIES, PAR_ID } from '../data/lois';
import { FINS } from '../data/fins';
import { detecterFin, jouerTour, nouvelEtat, simuler, tirerLoi } from '../simulation/moteur';
import { NOMS_DEMO, detecterVote, extraireRaison, promptPour, voteDemo } from '../simulation/votes';
import * as sauv from '../simulation/sauvegarde';
import { CLES, ERES, NOMS } from '../simulation/types';
import type { Bulletin, Config, Enregistrement, Etat, Loi, ModeConseil, Rapport, Vote } from '../simulation/types';
import type { Monde } from '../ville/monde';
import { heureDuTour } from '../ville/monde';
import type { Ville } from '../ville/ville';
import { son } from '../audio/audio';
import { ecranFin, resumeTexte } from './fin';
import { $, $$, COUL, IC, ICONES, LOGO, el, esc, nombre, puces, toast } from './outils';

type Phase = 'titre' | 'loi' | 'delib' | 'suite' | 'fin';
const SITES: Record<string, string> = { CLAUDE: 'https://claude.ai/new', GEMINI: 'https://gemini.google.com/app', 'MY AI': 'https://web.snapchat.com/', CHATGPT: 'https://chatgpt.com/', MISTRAL: 'https://chat.mistral.ai/', COPILOT: 'https://copilot.microsoft.com/' };
const COUL_VOTE: Record<Vote, string> = { POUR: '#39ff14', CONTRE: '#ff3b47', ABSTENTION: '#aab4bd' };
/** Distance de caméra confortable selon la taille de la ville. */
const DIST = { 1: 52, 2: 56, 3: 64, 4: 72 };

export class Jeu {
  phase: Phase = 'titre';
  private ui = $('#ui'); private config!: Config; private etat!: Etat; private loi!: Loi; private rapports: Rapport[] = []; private date = '';
  private rejeu: Enregistrement | null = null; private direct = false;
  private brouillon: (Bulletin | null)[] = []; private textes: string[] = [];
  private affiche: Record<string, number> = {}; private jeton = 0; private minuteries: number[] = [];
  private hud!: HTMLElement; private info!: HTMLElement; private outils!: HTMLElement;

  constructor(private monde: Monde, private ville: Ville) {
    this.coquille();
    ville.surEvenement = q => {
      if (q === 'pousse') son.jouer('impactMining_000', 0.22, 0.8 + Math.random() * 0.5, 0.09);
      else if (q === 'ecroule') son.jouer('impactWood_heavy_000', 0.3, 0.6 + Math.random() * 0.4, 0.09);
      else if (q === 'verre') { son.jouer('impactGlass_heavy_000', 0.5, 0.8 + Math.random() * 0.4); son.explosion(); } else son.explosion();
    };
    addEventListener('pointerdown', () => void son.demarrer(), { capture: true });
    // Sur téléphone (pas de clavier), toucher la ville fait revenir l'interface cachée.
    $('#scene').addEventListener('pointerup', e => { if (e.pointerType === 'touch' && document.body.classList.contains('cine')) this.cine(); });
    addEventListener('keydown', e => { void son.demarrer(); this.touche(e); });
    addEventListener('paste', e => this.collage(e));
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) void this.importer(f); });
    this.titre();
  }

  // ───────────── Structure permanente ─────────────
  private coquille() {
    this.hud = el(`<div id="hud" class="cache"><div class="id-ville"><b></b><span></span></div><div class="jauges">${CLES.map(c => `<div class="jauge" data-c="${c}" style="--c:${COUL[c]}"><div class="l"><span>${NOMS[c]}</span><span class="n">50</span></div><div class="barre"><i style="--v:50%"></i></div></div>`).join('')}</div><div class="compteurs"><span>Habitants</span><b class="pop">0</b><span>Trésor</span><b class="tre">0</b></div></div>`);
    this.info = el('<div id="info" class="cache"><em>INFO</em><div><p></p></div></div>');
    this.outils = el(`<div id="outils"><button data-o="menu" title="Menu (Échap)">${IC.maison}</button><button data-o="muet" title="Son (M)">${son.muet ? IC.muet : IC.son}</button><button data-o="cine" title="Cacher l'interface (H)">${IC.cine}</button><button data-o="plein" title="Plein écran (F)">${IC.plein}</button></div>`);
    this.outils.onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; ({ menu: () => this.menu(), muet: () => this.muet(), cine: () => this.cine(), plein: () => this.plein() })[b.dataset.o as 'menu']?.(); b.blur(); };
    this.ui.append(this.hud, this.info, this.outils, el('<div id="flash"></div>'));
    const defile = this.info.querySelector('p')!; let x = 0;
    const pas = (t0: number) => (t: number) => { const dt = Math.min(50, t - t0); if (this.titres.length && !this.info.classList.contains('cache')) { x -= dt * innerWidth / 11500; if (x < -defile.offsetWidth) { x = defile.parentElement!.offsetWidth; } defile.style.transform = `translate(${x}px,-50%)`; } requestAnimationFrame(pas(t)); };
    requestAnimationFrame(pas(performance.now()));
    this.actualites = l => { this.titres = l; x = innerWidth * 0.1; defile.innerHTML = l.map(esc).join('<span>⬢</span>'); };
  }
  private titres: string[] = []; private actualites: (l: string[]) => void = () => {};
  private enlever(...ids: string[]) { for (const i of ids) $$('#' + i).forEach(e => e.remove()); $$('.boite').forEach(e => e.remove()); }
  private apres(ms: number, f: () => void) { const j = this.jeton; this.minuteries.push(window.setTimeout(() => { if (j === this.jeton) f(); }, ms)); }
  /** Annule toutes les animations programmées (changement de phase). */
  private couper() { this.jeton++; this.minuteries.forEach(clearTimeout); this.minuteries = []; }

  // ───────────── Écran titre ─────────────
  titre() {
    this.couper(); this.phase = 'titre'; this.rejeu = null; this.direct = false; document.body.classList.remove('crise', 'cine');
    this.enlever('loi', 'delib', 'suite', 'fin', 'titre', 'bandeau', 'rejeu'); this.hud.classList.add('cache'); this.info.classList.add('cache'); this.outils.classList.add('titre'); this.outils.classList.remove('final'); this.outils.hidden = false;
    for (const b of ['feu', 'sirene', 'foule'] as const) son.boucle(b, 0); son.boucle('vent', 0.45);
    const e = nouvelEtat({ ville: '', mode: 'demo', noms: NOMS_DEMO, regle: 'majorite', duree: 10, seed: 5 });
    Object.assign(e, { ere: 4, population: 16000, visuels: ['agora', 'parc', 'eolienne', 'ecole'] }); Object.assign(e.ind, { prosperite: 70, bonheur: 68, confiance: 66, environnement: 70, libertes: 66 });
    this.ville.generer(5); this.ville.appliquer(e, null, true); this.monde.fixerHumeur(e.ind, true); this.monde.fixerHeure(0.735, true);
    this.monde.orbite = true; this.monde.decalage = 0; this.monde.viser(innerWidth < innerHeight ? { x: 0, y: -14, z: 0, dist: 78, tangage: 0.42, lacet: 0.7 } : { x: -11, y: 3, z: 8, dist: 66, tangage: 0.36, lacet: 0.7 });
    const c = sauv.enCours();
    const t = el(`<div id="titre"><div class="accueil">${LOGO}<h1>TRIADE</h1><p class="sous">Système de décision à trois intelligences.<br>Elles votent chaque loi. La ville subit.</p>
      <div class="menu"><button class="btn" data-a="nouvelle">Nouvelle partie</button>${c ? `<button class="btn sombre" data-a="continuer">Continuer <small>${esc(c.config.ville)}, loi ${c.tours.length + 1}/${c.config.duree}</small></button>` : ''}
      <button class="btn sombre" data-a="expose">Mode exposé <small>rejouer une partie</small></button><button class="btn sombre" data-a="demo">Démo rapide <small>votes simulés, 2 min</small></button></div>
      <p class="credit">Inspiré des MAGI de Neon Genesis Evangelion (Hideaki Anno, 1995)</p></div></div>`);
    t.onclick = ev => {
      const a = (ev.target as HTMLElement).closest('button')?.dataset.a; if (!a) return; son.jouer('select_002', 0.5);
      if (a === 'nouvelle') this.reglages();
      if (a === 'continuer' && c) this.reprendre(c);
      if (a === 'expose') this.expose();
      if (a === 'demo') this.commencer({ ville: 'Nouvelle-Agora', mode: 'demo', noms: [...NOMS_DEMO], regle: 'majorite', duree: 6, seed: Math.floor(Math.random() * 1e9) });
    };
    this.ui.append(t);
  }

  private reglages() {
    const mem = (() => { try { return JSON.parse(localStorage.getItem('triade.reglages') ?? '{}'); } catch { return {}; } })();
    const v = { mode: 'ia' as ModeConseil, regle: 'majorite', duree: '10', ville: 'Nouvelle-Agora', noms: ['CLAUDE', 'GEMINI', 'MY AI'], ...mem };
    const groupe = (cle: string, l: [string, string, string?][]) => `<div class="choix" data-g="${cle}">${l.map(([k, t, s]) => `<button data-k="${k}" class="${String((v as any)[cle]) === k ? 'on' : ''}">${t}${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>`;
    const b = el(`<div class="boite"><div class="cadre"><h2>Nouvelle partie</h2>
      <div class="deux"><div class="champ"><label>Nom de la ville</label><input id="r-ville" maxlength="24" value="${esc(v.ville)}"></div><div class="champ"><span>Durée</span>${groupe('duree', [['6', '6 lois'], ['10', '10 lois'], ['15', '15 lois']])}</div></div>
      <div class="champ"><span>Qui gouverne ?</span>${groupe('mode', [['ia', '3 vraies IA', 'Copier-coller leurs réponses'], ['humains', '3 humains', 'Vote à main levée'], ['seul', '1 décideur', 'Pour comparer'], ['demo', 'Votes simulés', 'Sans copier-coller']])}</div>
      <div class="champ" id="r-noms"><span>Noms des trois membres</span><div class="trio">${[0, 1, 2].map(i => `<input maxlength="14" data-n="${i}" value="${esc(v.noms[i])}">`).join('')}</div></div>
      <div class="champ"><span>Règle de vote</span>${groupe('regle', [['majorite', 'Majorité', '2 voix POUR sur 3'], ['unanimite', 'Unanimité', '3 voix POUR sur 3']])}</div>
      <div class="rangee"><button class="btn sombre" data-a="non">Retour</button><button class="btn vert" data-a="oui">Fonder la ville <kbd>Entrée</kbd></button></div></div></div>`);
    const maj = () => { $('#r-noms', b).hidden = v.mode === 'demo' || v.mode === 'seul'; $$('.choix', b).find(x => x.dataset.g === 'regle')!.parentElement!.hidden = v.mode === 'seul'; };
    const go = () => {
      const ville = $<HTMLInputElement>('#r-ville', b).value.trim() || 'Nouvelle-Agora', noms = $$<HTMLInputElement>('[data-n]', b).map((i, k) => i.value.trim().toUpperCase() || ['CLAUDE', 'GEMINI', 'MY AI'][k]);
      localStorage.setItem('triade.reglages', JSON.stringify({ ...v, ville, noms })); b.remove();
      this.commencer({ ville, mode: v.mode, noms: v.mode === 'demo' ? [...NOMS_DEMO] : noms, regle: v.regle as Config['regle'], duree: +v.duree, seed: Math.floor(Math.random() * 1e9) });
    };
    b.onclick = e => {
      const t = (e.target as HTMLElement).closest('button'); if (!t) return; son.jouer('click_002', 0.5);
      const g = t.closest<HTMLElement>('.choix')?.dataset.g; if (g) { (v as any)[g] = t.dataset.k; $$('button', t.parentElement!).forEach(x => x.classList.toggle('on', x === t)); maj(); }
      if (t.dataset.a === 'non') b.remove(); if (t.dataset.a === 'oui') go();
    };
    b.onkeydown = e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); go(); } };
    maj(); this.ui.append(b);
  }

  // ───────────── Mode exposé ─────────────
  private exemple(seed: number): Enregistrement {
    const config: Config = { ville: 'Nouvelle-Agora', mode: 'demo', noms: [...NOMS_DEMO], regle: 'majorite', duree: 6, seed };
    let e = nouvelEtat(config); const tours: Enregistrement['tours'] = [];
    while (!e.fin) { const l = tirerLoi(e), votes = [0, 1, 2].map(m => voteDemo(e, l, m)); tours.push({ loi: l.id, votes }); e = jouerTour(e, l, votes).apres; }
    return { ...sauv.enregistrement(config, tours, 'exemple-' + seed), fin: e.fin };
  }
  private expose() {
    const l = sauv.parties(), ex = EXEMPLES.map(s => this.exemple(s));
    const carte = (p: Enregistrement, i: string, supp: boolean) => `<div class="partie"><div><b>${esc(p.config.ville)}</b><small>${p.tours.length} lois · ${p.config.mode === 'demo' ? 'votes simulés' : p.config.mode === 'seul' ? '1 décideur' : esc(p.config.noms.join(', '))}${p.fin ? ' · fin : ' + FINS[p.fin].titre : ''}${supp ? ' · ' + new Date(p.date).toLocaleDateString('fr-FR') : ''}</small></div>${supp ? `<button class="lien" data-x="${i}">Supprimer</button><button class="lien" data-e="${i}">Exporter</button>` : ''}<button class="btn" data-j="${i}">Rejouer</button></div>`;
    const b = el(`<div class="boite"><div class="cadre"><h2>Mode exposé</h2><p style="font-size:1.6rem;line-height:1.35;color:var(--doux)">Joue ta partie à la maison avec les vraies IA : elle s'enregistre ici toute seule. Le jour J, appuie sur <b>Espace</b> pour chaque loi, sans rien recoller.</p>
      ${l.length ? l.map((p, i) => carte(p, 'p' + i, true)).join('') : '<p style="font-size:1.6rem">Aucune partie terminée pour l\'instant. En attendant, deux exemples pour t\'entraîner :</p>'}
      ${ex.map((p, i) => carte(p, 'x' + i, false)).join('')}
      <div class="touches"><kbd>Espace</kbd><span>Loi suivante / passer</span><kbd>L</kbd><span>Voter cette loi en direct</span><kbd>Fin</kbd><span>Aller à la conclusion</span><kbd>H</kbd><span>Cacher l'interface</span><kbd>F</kbd><span>Plein écran</span><kbd>M</kbd><span>Couper le son</span><kbd>R</kbd><span>Recommencer</span><kbd>Échap</kbd><span>Menu</span></div>
      <div class="rangee"><button class="btn sombre" data-a="non">Retour</button><button class="btn sombre" data-a="import">Importer un fichier .json</button></div><input type="file" accept=".json,application/json" hidden></div></div>`);
    const trouver = (k: string) => (k[0] === 'p' ? l : ex)[+k.slice(1)];
    b.onclick = e => {
      const t = (e.target as HTMLElement).closest('button'); if (!t) return; son.jouer('click_002', 0.5); const d = t.dataset;
      if (d.a === 'non') b.remove();
      if (d.a === 'import') $<HTMLInputElement>('input', b).click();
      if (d.j) this.rejouer(trouver(d.j));
      if (d.e) { sauv.telecharger(this.nomFichier(trouver(d.e)), JSON.stringify(trouver(d.e), null, 1)); toast('Partie exportée : copie ce fichier sur ta clé USB.'); }
      if (d.x) { if (t.textContent !== 'Sûr ?') { t.textContent = 'Sûr ?'; return; } sauv.effacer(trouver(d.x).date); b.remove(); this.expose(); }
    };
    $<HTMLInputElement>('input', b).onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void this.importer(f); };
    this.ui.append(b);
  }
  private nomFichier(p: Enregistrement) { return `triade-${p.config.ville.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.json`; }
  private async importer(f: File) {
    try {
      const p = JSON.parse(await f.text());
      if (!sauv.valide(p) || !p.tours.length) throw 0;
      sauv.archiver(p); toast('Partie importée.'); this.rejouer(p);
    } catch { toast("Ce fichier n'est pas une partie TRIADE valide.", true); }
  }

  // ───────────── Départs ─────────────
  private preparer(config: Config, date: string) {
    this.couper(); this.enlever('titre', 'fin', 'loi', 'delib', 'suite', 'bandeau', 'rejeu'); document.body.classList.remove('crise');
    this.config = config; this.date = date; this.etat = nouvelEtat(config); this.rapports = []; this.direct = false;
    this.ville.generer(config.seed % 100000, config.mode === 'seul' ? 1 : 3); this.monde.orbite = true;
    $('.id-ville b', this.hud).textContent = config.ville; this.affiche = {};
    this.hud.classList.remove('cache'); this.info.classList.remove('cache'); this.outils.classList.remove('titre', 'final'); this.outils.hidden = false;
    this.actualites([`Fondation de ${config.ville} : la Triade entre en fonction`, 'Les habitants retiennent leur souffle', 'Première loi attendue dans la journée']);
  }
  private montrer() { // pose l'état actuel dans la ville, sans animation
    this.ville.appliquer(this.etat, this.rapports[this.rapports.length - 1] ?? null, true);
    this.monde.fixerHumeur(this.etat.ind, true); this.monde.fixerHeure(heureDuTour(this.etat.tour), true); this.majHud(false); this.ambianceSonore();
  }
  commencer(config: Config) {
    this.rejeu = null; this.preparer(config, new Date().toISOString()); this.montrer();
    Object.assign(this.monde.cam, { dist: 120, tangage: 0.9 }); this.monde.planLarge(); son.jouer('maximize_006', 0.5); this.ouvrirLoi();
  }
  private reprendre(p: Enregistrement) {
    this.rejeu = null; this.preparer(p.config, p.date);
    for (const r of simuler(p.config, p.tours)) { this.rapports.push(r); this.ville.appliquer(r.apres, r, true); this.etat = r.apres; }
    this.montrer(); if (this.etat.fin) this.conclure(); else this.ouvrirLoi();
  }
  rejouer(p: Enregistrement) { this.rejeu = p; this.preparer(p.config, p.date); this.montrer(); Object.assign(this.monde.cam, { dist: 120, tangage: 0.9 }); this.ouvrirLoi(); }

  // ───────────── 1. La loi ─────────────
  private get prevu() { return this.rejeu?.tours[this.rapports.length] ?? null; }
  private ouvrirLoi() {
    this.couper(); this.enlever('suite', 'loi', 'delib', 'fin', 'rejeu'); this.phase = 'loi'; this.direct = false; this.brouillon = []; this.textes = ['', '', ''];
    const prevu = this.prevu; this.loi = (prevu && PAR_ID.get(prevu.loi)) || tirerLoi(this.etat);
    this.ville.triade.repos(); this.monde.viser({ x: 0, y: 1.5, z: 0, dist: DIST[this.etat.ere], tangage: 0.5 }); this.monde.decalage = 0.14; this.monde.vitesse = 0.035;
    this.monde.fixerHeure(heureDuTour(this.etat.tour)); this.majHud(false);
    son.jouer('maximize_006', 0.5); son.bip(520, 0.14, 0.1, 'triangle', 0, 660);
    this.dessinerLoi(prevu || this.config.mode === 'demo' ? 'auto' : this.config.mode === 'ia' ? 'lire' : 'voter');
    if (this.rejeu) this.ui.append(el(`<div id="rejeu"><b>REJEU ${Math.min(this.rapports.length + 1, this.rejeu.tours.length)}/${this.rejeu.tours.length}</b> <button class="lien" data-r="l">Voter en direct (L)</button> <button class="lien" data-r="fin">Conclusion (Fin)</button></div>`));
    $$('#rejeu button').forEach(b => { b.onclick = () => { b.blur(); b.dataset.r === 'l' ? this.enDirect() : this.allerFin(); }; });
  }
  private dessinerLoi(etape: 'lire' | 'voter' | 'auto') {
    $('#loi')?.remove(); $('#rejeu')?.toggleAttribute('hidden', etape !== 'auto');
    const l = this.loi, n = this.config.mode === 'seul' ? 1 : 3, ia = this.config.mode === 'ia' || (this.direct && this.config.mode === 'demo');
    const c = el(`<div id="loi" class="cadre"><div class="loi-tete"><div class="hexicone">${ICONES[l.categorie]}</div><div><div class="surtitre"><span>Proposition de loi n° ${this.etat.tour}/${this.config.duree}</span><span>${CATEGORIES[l.categorie]}</span></div><h2>${esc(l.titre)}</h2>${etape === 'voter' && ia ? '' : `<p class="desc">${esc(l.description)}</p>`}</div></div></div>`);
    if (etape === 'voter') {
      const noms = n === 1 ? ['LE DÉCIDEUR'] : this.config.noms;
      c.append(el(`<div class="zones ${ia ? '' : 'gros'} ${n === 1 ? 'une' : ''}">${noms.map((m, i) => `<div class="zone" data-m="${i}"><h3><span>${esc(m)}</span>${ia ? '<button class="lien tactile" data-coller>Coller</button>' : ''}${ia && SITES[m] ? `<button class="lien" data-site="${SITES[m]}">Ouvrir</button>` : ''}</h3><textarea spellcheck="false" placeholder="Colle ici la réponse"></textarea><div class="votes">${(['POUR', 'CONTRE', 'ABSTENTION'] as Vote[]).map(v => `<button data-v="${v}">${v === 'ABSTENTION' ? 'ABST.' : v}</button>`).join('')}</div></div>`).join('')}</div>`));
    }
    const note = etape === 'lire' ? 'Copie le prompt, colle-le dans les trois IA, puis rapporte leurs réponses ici.' : etape === 'auto' ? (this.config.mode === 'demo' && !this.rejeu ? 'Votes simulés : trois doctrines programmées, pas de vraies IA.' : '') : ia ? 'Ctrl+V remplit tout seul la prochaine case vide. Le vote est détecté automatiquement.' : 'Chaque membre choisit son vote.';
    c.append(el(`<div class="actions"><span class="note">${note}</span>${etape !== 'auto' && ia ? '<button class="btn sombre" data-a="copier">Copier le prompt <kbd>C</kbd></button>' : ''}${etape === 'lire' ? '<button class="btn" data-a="voter">Saisir les votes <kbd>Espace</kbd></button>' : '<button class="btn vert" data-a="delib">Délibérer <kbd>Espace</kbd></button>'}</div>`));
    if (etape === 'auto') { const d = this.rejeu ? 6500 : 8000; c.append(el(`<div class="compte" style="--d:${d}ms"></div>`)); this.apres(d, () => this.deliberer()); }
    c.onclick = e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; b.blur();
      if (b.dataset.a === 'copier') void this.copierPrompt();
      if (b.dataset.a === 'voter') this.dessinerLoi('voter');
      if (b.dataset.a === 'delib') this.deliberer();
      if (b.hasAttribute('data-coller')) { const z = b.closest<HTMLElement>('.zone')!, t = $<HTMLTextAreaElement>('textarea', z); navigator.clipboard?.readText().then(x => { t.value = x; this.lireTexte(+z.dataset.m!, x); }).catch(() => { toast('Appuie longuement dans la case pour coller.', true); t.focus(); }); }
      if (b.dataset.site) { void this.copierPrompt(true); open(b.dataset.site, '_blank', 'noopener'); }
      if (b.dataset.v) { const m = +b.closest<HTMLElement>('.zone')!.dataset.m!; this.fixerVote(m, b.dataset.v as Vote); }
    };
    $$<HTMLTextAreaElement>('textarea', c).forEach((t, m) => { t.value = this.textes[m]; t.oninput = () => this.lireTexte(m, t.value); });
    this.ui.append(c); this.etape = etape; this.monde.decalage = etape === 'voter' && ia ? 0.24 : 0.14; this.majVotes();
  }
  private etape: 'lire' | 'voter' | 'auto' = 'lire';
  private async copierPrompt(discret = false) {
    const ok = await sauv.copier(promptPour(this.etat, this.loi)); son.jouer(ok ? 'confirmation_001' : 'error_004', 0.5);
    toast(ok ? 'Prompt copié : colle-le dans les trois IA.' : 'Copie impossible : réessaie.', !ok);
    if (ok && !discret && this.etape === 'lire') this.dessinerLoi('voter');
  }
  private lireTexte(m: number, t: string) {
    this.textes[m] = t; const v = detecterVote(t);
    if (v) this.brouillon[m] = { vote: v, raison: extraireRaison(t) }; else if (this.brouillon[m]) this.brouillon[m] = t.trim() ? { ...this.brouillon[m]!, raison: extraireRaison(t) } : null;
    this.majVotes();
  }
  private fixerVote(m: number, vote: Vote) { son.jouer('switch_002', 0.5); this.brouillon[m] = { vote, raison: extraireRaison(this.textes[m] ?? '') }; this.majVotes(); }
  private majVotes() {
    $$('#loi .zone').forEach((z, m) => { const v = this.brouillon[m]?.vote; z.style.setProperty('--c', v ? COUL_VOTE[v] : '#5a4a33'); $$('.votes button', z).forEach(b => b.classList.toggle('on', b.dataset.v === v)); });
    const b = $<HTMLButtonElement>('#loi [data-a=delib]'); if (b && this.etape === 'voter') b.disabled = !this.complet();
  }
  private complet() { const n = this.config.mode === 'seul' ? 1 : 3; return Array.from({ length: n }, (_, i) => this.brouillon[i]).every(Boolean); }
  /** Ctrl+V n'importe où : remplit la prochaine case vide. */
  private collage(e: ClipboardEvent) {
    if (this.phase !== 'loi' || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName) || $('.boite')) return;
    if (this.etape === 'auto' || !(this.config.mode === 'ia' || this.direct)) return;
    const t = e.clipboardData?.getData('text') ?? ''; if (!t.trim()) return;
    if (t.includes('Réponds exactement sous ce format')) return toast("C'est le prompt : colle-le dans les IA, pas ici.", true);
    if (this.etape === 'lire') this.dessinerLoi('voter');
    const m = [0, 1, 2].find(i => !this.textes[i].trim() && !this.brouillon[i]); if (m === undefined) return;
    this.lireTexte(m, t); const z = $$<HTMLTextAreaElement>('#loi textarea')[m]; if (z) z.value = t; son.jouer('confirmation_001', 0.5);
    if (!this.brouillon[m]) toast(`Vote de ${this.config.noms[m]} non reconnu : clique sur POUR, CONTRE ou ABST.`, true);
  }

  // ───────────── 2. La délibération ─────────────
  private deliberer() {
    if (this.phase !== 'loi') return;
    let votes: Bulletin[];
    if (this.etape === 'auto') votes = this.prevu?.votes ?? [0, 1, 2].map(m => voteDemo(this.etat, this.loi, m));
    else { if (!this.complet()) { toast('Il manque encore un vote.', true); son.jouer('error_004', 0.5); return; } votes = this.brouillon.slice(0, this.config.mode === 'seul' ? 1 : 3) as Bulletin[]; }
    this.couper(); this.phase = 'delib'; $('#loi')?.remove(); $('#rejeu')?.remove(); (document.activeElement as HTMLElement)?.blur();
    const r = jouerTour(this.etat, this.loi, votes); this.enAttente = r;
    this.hud.classList.add('cache'); this.info.classList.add('cache'); this.outils.hidden = true;
    this.monde.decalage = -0.02; this.monde.viser({ x: 0, y: 8, z: 0, dist: 27, tangage: 0.2 }); this.monde.vitesse = 0.16; this.ville.triade.charger(); son.jouer('lowThreeTone', 0.45);
    const seul = votes.length === 1, noms = seul ? ['LE DÉCIDEUR'] : this.config.noms;
    const d = el(`<div id="delib"><div class="surtitre">${seul ? 'Le décideur tranche' : 'La Triade délibère'}</div><div class="texte-loi">${esc(this.loi.titre)}</div><div class="hexas">${votes.map((_, m) => `<div class="membre"><div class="hexa"><div><span class="nom">${esc(noms[m])}</span><span class="v">—</span><span class="calc"></span></div></div><div class="raison"></div></div>`).join('')}</div><div class="verdict"></div><button class="btn sombre passer">Passer <kbd>Espace</kbd></button></div>`);
    $('.passer', d).onclick = () => this.suivant();
    this.ui.append(d);
    const ms = $$('.membre', d), calc = window.setInterval(() => { if (!d.isConnected) return clearInterval(calc); ms.forEach(m => { if (!m.classList.contains('vote')) $('.calc', m).textContent = Math.random().toString(16).slice(2, 14).toUpperCase(); }); if (ms.some(m => m.classList.contains('actif'))) son.calcul(); }, 75);
    let t = 350;
    votes.forEach((b, m) => {
      const long = b.raison.length, ecrit = long ? Math.min(1500, 300 + long * 14) : 250;
      this.apres(t, () => ms[m].classList.add('actif')); t += 850;
      this.apres(t, () => this.reveler(ms[m], m, b, ecrit)); t += ecrit + 350;
    });
    this.apres(t + 150, () => this.verdict(d, r)); this.apres(t + 2500, () => this.consequences());
  }
  private enAttente: Rapport | null = null;
  private reveler(x: HTMLElement, m: number, b: Bulletin, duree: number) {
    if (x.classList.contains('vote')) return;
    x.classList.remove('actif'); x.classList.add('vote'); x.style.setProperty('--c', COUL_VOTE[b.vote]);
    const v = $('.v', x); v.textContent = b.vote; v.classList.toggle('abst', b.vote === 'ABSTENTION'); $('.calc', x).textContent = '';
    this.ville.triade.vote(m, b.vote); if (duree) son.vote(b.vote);
    const z = $('.raison', x), t = b.raison ? `« ${b.raison} »` : ''; z.classList.toggle('long', t.length > 150);
    if (!duree) { z.textContent = t; return; }
    const t0 = performance.now(); const ecrire = () => { if (!z.isConnected) return; const n = Math.ceil(t.length * Math.min(1, (performance.now() - t0) / duree)); if (z.textContent!.length >= t.length && n >= t.length) return; if (n % 3 === 0) son.frappe(); z.textContent = t.slice(0, n); if (n < t.length) requestAnimationFrame(ecrire); }; if (t) ecrire();
  }
  private verdict(d: HTMLElement, r: Rapport) {
    const c = r.adoptee ? '#39ff14' : '#ff3b47', z = $('.verdict', d); if (z.childElementCount) return; z.style.setProperty('--c', c);
    z.innerHTML = `<div style="${r.adoptee ? '' : 'color:#fff'}">${r.adoptee ? 'ADOPTÉE' : 'REJETÉE'}${r.votes.length === 3 ? ' ' + this.score(r) : ''}</div>`;
    this.flash(c); son.verdict(r.adoptee); this.ville.triade.verdict(r.adoptee); this.monde.secousse = 0.7;
  }
  /** À l'unanimité, « 2-0 » pour une loi rejetée serait trompeur : on affiche « 2/3 ». */
  private score(r: Rapport) { return this.config.regle === 'unanimite' ? `${r.pour}/3` : `${r.pour}-${r.contre}`; }
  private flash(c: string) { const f = $('#flash'); f.style.setProperty('--c', c); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }

  // ───────────── 3. Les conséquences ─────────────
  private consequences() {
    const r = this.enAttente; if (!r || this.phase !== 'delib') return; this.enAttente = null;
    this.couper(); this.phase = 'suite'; $('#delib')?.remove(); this.hud.classList.remove('cache'); this.info.classList.remove('cache'); this.outils.hidden = false;
    this.rapports.push(r); this.etat = r.apres; this.sauver();
    this.monde.fixerHumeur(r.apres.ind); this.monde.vitesse = 0.05; this.monde.decalage = innerWidth < innerHeight ? 0.16 : 0; this.ville.appliquer(r.apres, r, false);
    const z = this.ville.cible; this.monde.viser(z ? { x: z.x * 0.75, y: 2, z: z.z * 0.75, dist: 36, tangage: 0.46 } : { x: 0, y: 2, z: 0, dist: 50, tangage: 0.45 });
    this.apres(5200, () => this.monde.viser({ x: 0, y: 1.5, z: 0, dist: DIST[r.apres.ere] - 8, tangage: 0.48 }));
    this.apres(450, () => this.majHud(true)); this.actualites(r.titres); this.ambianceSonore();
    const crise = r.alerte === 'emeutes' || r.alerte === 'guerre'; document.body.classList.toggle('crise', crise);
    const ban: [string, string, string][] = [];
    if (r.apres.ere > r.avant.ere) ban.push([ERES[r.apres.ere], 'La ville change d’ère', '#39ff14']); if (r.apres.ere < r.avant.ere) ban.push([ERES[r.apres.ere], 'La ville régresse', '#ff8a00']);
    const al = { emeutes: ['Émeutes', 'L’ordre s’effondre'], guerre: ['Guerre civile', 'La ville se déchire'], dictature: ['Ville sous contrôle', 'Plus personne ne proteste'], smog: ['Alerte pollution', 'L’air devient irrespirable'] } as const;
    if (r.alerte) ban.push([al[r.alerte][0], al[r.alerte][1], r.alerte === 'dictature' ? '#9cc4ee' : '#ff3b47']);
    ban.forEach(([a, b, c], i) => this.apres(900 + i * 3300, () => { $('#bandeau')?.remove(); const x = el(`<div id="bandeau" style="--c:${c}">${a}<small>${b}</small></div>`); this.ui.append(x); setTimeout(() => x.remove(), 3400); c === '#39ff14' ? son.jouer('powerUp2', 0.5) : son.alarme(); }));

    const nom = { loi: r.adoptee ? 'Loi appliquée' : 'Loi abandonnée', differe: 'Conséquence d’une ancienne loi', combo: 'Bascule', evenement: 'Événement', derive: 'Tendance' } as const, coul = { loi: 'var(--orange)', differe: '#ffd257', combo: '#ff5ad1', evenement: '#6fb7ff', derive: '#aab4bd' } as const;
    const ordre = ['loi', 'combo', 'differe', 'evenement', 'derive'], ls = [...r.lignes].sort((a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type)).slice(0, 4);
    const p = el(`<div id="suite" class="cadre" style="--bord:${r.adoptee ? 'var(--vert)' : 'var(--rouge)'}"><div class="sceau"><span>${r.adoptee ? 'Adoptée' : 'Rejetée'}</span><span>${r.votes.length === 3 ? this.score(r) : ''}</span></div><div class="corps">${ls.map((l, i) => `<div class="ligne ${l.type === 'derive' && i ? 'mini' : ''}" style="--c:${coul[l.type]};animation-delay:${0.3 + i * 0.35}s"><small>${nom[l.type]}</small><p>${esc(l.titre)}</p>${puces(l.effets)}</div>`).join('')}${r.loi.repere ? `<div class="repere" style="animation-delay:${0.5 + ls.length * 0.35}s"><b>Dans la vraie vie</b>${esc(r.loi.repere)}</div>` : ''}</div><button class="btn">${r.fin ? 'Voir la fin' : 'Loi suivante'} <kbd>Espace</kbd></button></div>`);
    $('.btn', p).onclick = () => this.suivant(); this.apres(1300, () => this.ui.append(p));
  }
  private ambianceSonore() {
    const r = this.rapports[this.rapports.length - 1], cr = this.ville.sirene;
    son.boucle('feu', Math.min(0.9, this.ville.intensiteFeu * 1.4)); son.boucle('sirene', cr * 0.5); son.boucle('foule', r?.alerte === 'guerre' ? 0.9 : r?.alerte === 'emeutes' ? 0.6 : 0.06 * this.etat.ere); son.boucle('vent', 0.45);
  }
  private sauver() {
    if (this.rejeu) return;
    const p = sauv.enregistrement(this.config, this.rapports.map(r => ({ loi: r.loi.id, votes: r.votes })), this.date);
    if (this.etat.fin) { sauv.archiver({ ...p, fin: this.etat.fin }); sauv.oublier(); } else sauv.sauver(p);
  }

  // ───────────── 4. La fin ─────────────
  private conclure() {
    this.couper(); this.enlever('loi', 'delib', 'suite', 'bandeau', 'rejeu', 'fin'); this.phase = 'fin'; this.outils.hidden = false;
    const fin = this.etat.fin ?? detecterFin(this.etat, true)!, f = FINS[fin]; this.etat.fin = fin;
    this.hud.classList.add('cache'); this.info.classList.add('cache'); this.outils.classList.add('final'); this.flash(f.couleur);
    const der = this.rapports[this.rapports.length - 1];
    this.ville.appliquer(this.etat, der, false);
    this.monde.fixerHumeurBrute({ utopie: { utopie: 1 }, dictature: { dictature: 1 }, guerre: { chaos: 1 }, effondrement: { abandon: 1 }, catastrophe: { smog: 1 }, exode: { abandon: 0.8 }, fragile: {} }[fin]);
    this.monde.fixerHeure(Math.floor(this.monde.tCible) + { utopie: 1.3, dictature: 0.8, guerre: 0.76, effondrement: 0.66, catastrophe: 0.6, exode: 0.79, fragile: 1.34 }[fin]);
    document.body.classList.toggle('crise', fin === 'guerre'); this.ambianceSonore(); this.monde.decalage = innerWidth < innerHeight ? 0.3 : 0; this.monde.vitesse = 0.06;
    this.ville.triade.verdict(fin === 'utopie' || fin === 'fragile'); this.monde.viser({ x: 0, y: 3, z: 0, dist: 74, tangage: 0.4 }); this.recentrer = true;
    if (fin === 'utopie' || fin === 'fragile') son.jouer('powerUp2', 0.6); else son.alarme(); son.choc(0.8);
    this.ui.append(ecranFin(this.config, this.rapports, fin, {
      exporter: () => { const p = { ...sauv.enregistrement(this.config, this.rapports.map(r => ({ loi: r.loi.id, votes: r.votes })), this.date), fin }; sauv.telecharger(this.nomFichier(p), JSON.stringify(p, null, 1)); void sauv.copier(resumeTexte(this.config, this.rapports, fin)); son.jouer('confirmation_001', 0.5); toast('Fichier téléchargé et résumé copié.'); },
      rejouer: () => this.rejouer({ ...sauv.enregistrement(this.config, this.rapports.map(r => ({ loi: r.loi.id, votes: r.votes })), this.date), fin }),
      menu: () => this.titre(),
    }));
  }
  /** Sur l'écran de fin, la ville est cadrée à gauche du volet. */
  recentrer = false;
  decalageX() { return innerWidth < innerHeight ? 0 : this.phase === 'fin' ? 0.19 : this.phase === 'suite' && $('#suite') ? 0.09 : 0; }

  // ───────────── Commandes ─────────────
  private suivant() {
    if ($('.boite')) return;
    if (this.phase === 'loi') { if (this.etape === 'lire') { son.jouer('click_002', 0.5); this.dessinerLoi('voter'); } else this.deliberer(); }
    else if (this.phase === 'delib') {
      const r = this.enAttente!, d = $('#delib'); if (!d) return;
      if ($('.verdict', d).childElementCount) return this.consequences();
      this.couper(); $$('.membre', d).forEach((m, i) => this.reveler(m, i, r.votes[i], 0)); this.verdict(d, r); this.apres(1500, () => this.consequences());
    } else if (this.phase === 'suite') { if (!$('#suite')) return; son.jouer('click_002', 0.5); if (this.etat.fin) this.conclure(); else this.ouvrirLoi(); }
  }
  private allerFin() {
    if (!this.rejeu || this.phase === 'fin' || this.phase === 'titre') return;
    this.couper(); if (this.enAttente) { this.rapports.push(this.enAttente); this.etat = this.enAttente.apres; this.enAttente = null; }
    while (!this.etat.fin && this.prevu) { const t = this.prevu, r = jouerTour(this.etat, PAR_ID.get(t.loi)!, t.votes); this.rapports.push(r); this.etat = r.apres; this.ville.appliquer(r.apres, r, true); }
    if (this.etat.fin) this.conclure(); else this.ouvrirLoi();
  }
  private enDirect() { if (this.phase !== 'loi' || this.etape !== 'auto') return; this.couper(); this.direct = true; toast('Vote en direct : à vous de jouer.'); this.dessinerLoi('voter'); }
  private confirmer(t: string, oui: string, f: () => void) {
    if ($('.boite')) return;
    const b = el(`<div class="boite"><div class="cadre" style="width:56rem"><h2>${t}</h2><div class="rangee"><button class="btn sombre" data-a="non">Annuler</button><button class="btn" data-a="oui">${oui}</button></div></div></div>`);
    b.onclick = e => { const a = (e.target as HTMLElement).closest('button')?.dataset.a; if (a) b.remove(); if (a === 'oui') f(); };
    b.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); b.remove(); f(); } }; this.ui.append(b); $('[data-a=oui]', b).focus();
  }
  private menu() { if (this.phase === 'titre') { $('.boite')?.remove(); return; } if (this.phase === 'fin' || this.rejeu) return this.titre(); this.confirmer('Revenir au menu ? La partie est sauvegardée.', 'Menu', () => this.titre()); }
  private muet() { const m = son.basculer(); $('#outils [data-o=muet]').innerHTML = m ? IC.muet : IC.son; toast(m ? 'Son coupé' : 'Son activé'); }
  private cine() { document.body.classList.toggle('cine'); }
  private plein() { if (document.fullscreenElement) void document.exitFullscreen(); else if (!document.documentElement.requestFullscreen) toast('Plein écran indisponible sur ce téléphone.', true); else void document.documentElement.requestFullscreen().catch(() => toast('Plein écran refusé : appuie sur F11.', true)); }
  private touche(e: KeyboardEvent) {
    const c = e.target as HTMLElement, champ = /INPUT|TEXTAREA/.test(c.tagName);
    if (e.ctrlKey && e.key === 'Enter' && this.phase === 'loi') { e.preventDefault(); return this.deliberer(); }
    if (champ) { if (e.key === 'Escape') c.blur(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); if (document.body.classList.contains('cine')) return this.cine(); const b = $('.boite'); if (b) { b.remove(); return; } return this.menu(); }
    const k = e.key.toLowerCase();
    if (k === 'm') return this.muet(); if (k === 'f') return this.plein(); if (k === 'h') return this.cine();
    if ($('.boite')) return;
    if (k === ' ' || k === 'arrowright' || k === 'enter') { if (e.repeat) return; if (c.tagName === 'BUTTON' && k === 'enter') return; e.preventDefault(); return this.suivant(); }
    if (k === 'end') { e.preventDefault(); return this.allerFin(); }
    if (k === 'l') return this.enDirect();
    if (k === 'c' && this.phase === 'loi' && this.etape !== 'auto' && (this.config.mode === 'ia' || this.direct)) return void this.copierPrompt();
    if (k === 'r' && this.phase !== 'titre') return this.confirmer('Recommencer depuis la première loi ?', 'Recommencer', () => (this.rejeu ? this.rejouer(this.rejeu) : this.commencer({ ...this.config, seed: Math.floor(Math.random() * 1e9) })));
  }

  // ───────────── Bandeau du haut ─────────────
  private majHud(deltas: boolean) {
    const e = this.etat; $('.id-ville span', this.hud).textContent = `${ERES[e.ere]} · loi ${Math.min(e.tour, this.config.duree)}/${this.config.duree}`;
    for (const c of CLES) {
      const j = $(`.jauge[data-c=${c}]`, this.hud), v = e.ind[c], av = this.affiche[c] ?? v, d = Math.round(v) - Math.round(av);
      const i = $('i', j); i.style.setProperty('--v', v + '%'); i.style.setProperty('--pas', 500 / Math.max(1, v) + '%'); j.classList.toggle('danger', v < 25);
      this.rouler($('.n', j), c, v, String);
      if (deltas && d) { const x = el(`<div class="delta ${d > 0 ? 'p' : 'm'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</div>`); j.append(x); setTimeout(() => x.remove(), 3600); }
    }
    this.rouler($('.pop', this.hud), 'pop', e.population, nombre); this.rouler($('.tre', this.hud), 'tre', e.tresor, nombre);
  }
  private rouler(x: HTMLElement, cle: string, vers: number, f: (n: number) => string) {
    const de = this.affiche[cle] ?? vers, t0 = performance.now(); this.affiche[cle] = vers; vers = Math.round(vers);
    const pas = () => { if (this.affiche[cle] === undefined || Math.round(this.affiche[cle]) !== vers) return; const p = Math.min(1, (performance.now() - t0) / 1300), q = 1 - Math.pow(1 - p, 3); x.textContent = f(Math.round(de + (vers - de) * q)); if (p < 1) requestAnimationFrame(pas); }; pas();
  }
}
/** Parties d'exemple du mode exposé (votes simulés). */
const EXEMPLES = [147, 59];
