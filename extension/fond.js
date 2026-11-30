// Extension « Envoyer vers Déclic » : un clic sur l'ampoule (ou Alt + Maj + D, ou clic droit)
// lit le cours affiché, avec sa mise en forme, et l'ouvre dans Déclic.
// Le contenu passe dans l'adresse après le # : il n'est envoyé à aucun serveur.
import { extraireCours } from './extraction.js';

const DECLIC = 'https://farahboudaoud-sketch.github.io/declic/';

async function prevenir(tab, message) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (m) => alert(m), args: [message] });
  } catch {
    // Page où l'on ne peut rien afficher (page interne du navigateur) : un « ! » sur l'ampoule.
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: message });
  }
}

async function envoyer(tab) {
  if (!tab?.id) return;
  let resultat;
  try {
    // Le cours peut être affiché dans un cadre intégré : on lit chaque cadre accessible
    // et on garde celui qui contient le plus de texte.
    const resultats = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: extraireCours });
    const poids = (r) => (r?.donnees ? JSON.stringify(r.donnees).length : 0);
    resultat = resultats.map((x) => x.result).sort((a, b) => poids(b) - poids(a))[0];
  } catch {
    await prevenir(tab, 'Déclic ne peut pas lire cette page : ouvre ton cours, puis réessaie.');
    return;
  }
  if (!resultat || resultat.erreur) {
    await prevenir(tab, resultat?.erreur || 'Déclic ne trouve pas de texte sur cette page.');
    return;
  }
  await chrome.tabs.create({
    url: `${DECLIC}#recevoir=${encodeURIComponent(JSON.stringify(resultat.donnees))}`,
    index: tab.index + 1,
    openerTabId: tab.id,
  });
}

chrome.action.onClicked.addListener(envoyer);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'declic', title: 'Envoyer vers Déclic', contexts: ['page', 'selection'] });
});
chrome.contextMenus.onClicked.addListener((info, tab) => envoyer(tab));
