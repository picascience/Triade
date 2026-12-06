import './style.css';
import { chargerModeles } from './ville/modeles';
import { Monde } from './ville/monde';
import { Particules } from './ville/particules';
import { Ville } from './ville/ville';
import { Jeu } from './ui/jeu';

const charge = document.createElement('div'); charge.id = 'charge'; charge.innerHTML = 'TRIADE<div><i></i></div>'; document.body.append(charge);
const barre = charge.querySelector('i')!;

async function demarrer() {
  const monde = new Monde(document.querySelector<HTMLCanvasElement>('#scene')!), fx = new Particules();
  await Promise.all([chargerModeles(p => { barre.style.width = p * 90 + '%'; }), fx.charger(), document.fonts.load('20px KF'), document.fonts.load('20px KFN')]);
  const ville = new Ville(monde, fx), jeu = new Jeu(monde, ville);
  let t = performance.now(), lent = 0, images = 0, debut = t;
  const image = (n: number) => {
    const dt = Math.min(0.05, Math.max(0, (n - t) / 1000)); t = n;
    monde.decalageX = jeu.decalageX();
    monde.avancer(dt); ville.avancer(dt); fx.avancer(dt); monde.dessiner();
    // Si la machine peine, on allège automatiquement (résolution puis ombres).
    images++; if (n - debut > 2500) { const ips = images * 1000 / (n - debut); images = 0; debut = n; if (!document.hidden && document.hasFocus() && ips > 8 && ips < 42) { if (++lent >= 2) { lent = 0; monde.alleger(); } } else lent = 0; if (import.meta.env.DEV) (window as any).ips = ips; }
    requestAnimationFrame(image);
  };
  requestAnimationFrame(image);
  if (import.meta.env.DEV) Object.assign(window, { monde, ville, jeu });
  barre.style.width = '100%'; charge.style.opacity = '0'; setTimeout(() => charge.remove(), 700);
}
demarrer().catch(e => { console.error(e); charge.innerHTML = '<p style="max-width:60rem;text-align:center;line-height:1.4">Le jeu n\'a pas pu démarrer.<br>Vérifie que la carte graphique (WebGL) est activée.</p>'; });
