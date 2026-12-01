import { PEOPLE, COLORS, DAYS, MEAL_TYPES, addDays, challengePhase, dateLabel, dayIndex, emptyState, entryKey, mealKey, personStats, profileColor, ranking, todayISO, voteSummary } from './domain.mjs';
import { cloudConfigured, createStore, preference } from './store.mjs';

const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
let state = emptyState();
let store;
let selected = PEOPLE.find(person => person.id === preference('person')) || null;
const PAGES = ['today', 'calendar', 'meals', 'ranking', 'rules'];
let page = PAGES.includes(preference('page')) ? preference('page') : 'today';
let activeDay = 0;
let connection = cloudConfigured ? 'connecting' : 'local';
let busy = false;
let fatalError = '';
let toastTimer;
let lastToday = todayISO();
let homeRulesOpen = false;
let colorDraft = null;
let settingsBusy = false;
let mealBusy = false;
let mealDraft = null;
const pendingAnalyses = new Map();
let adminBusy = false;
let adminData = null;

const paths = {
  sprout: '<path d="M12 21v-9M12 13C5 14 3 8 3 4c7 0 10 4 9 9Zm0-3c0-6 5-8 9-8 0 6-4 10-9 8Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  trophy: '<path d="M8 3h8v7a4 4 0 0 1-8 0V3Zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 14v5m-4 2h8"/>',
  fire: '<path d="M12 3c1 4-3 5-3 8 0 1 1 2 2 2 2-1 2-3 2-3 3 2 5 4 5 6a6 6 0 0 1-12 0C4 10 10 8 12 3Z"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
  link: '<path d="m10 13 4-4m-5 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 0 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>',
  chevron: '<path d="m8 10 4 4 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  meal: '<path d="M4 3v8a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-2.5 1-4 3.5-4 7v4h4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Zm0 16a2 2 0 0 1 2-2h13v2H6"/><path d="M9 7h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/>',
  settings: '<path d="m9 3-.6 2-2 .9-1.9-.5-2 3.4 1.3 1.5v2.4L2.5 14l2 3.4 1.9-.5 2 .9.6 2.2h4l.6-2.2 2-.9 1.9.5 2-3.4-1.3-1.3v-2.4l1.3-1.5-2-3.4-1.9.5-2-.9L13 3Z"/><circle cx="11" cy="11.5" r="3"/>',
};
function icon(name, cls = '') { return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.sprout}</svg>`; }
function escape(value) { return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]); }
function mascot(person, mood = 'neutral', extra = '', colorOverride = null) {
  const phase = Math.max(0, PEOPLE.findIndex(candidate => candidate.id === person?.id));
  const color = colorOverride || (person ? profileColor(state, person.id) : 'green');
  // Keep the SVG filter in this document: external SVG filters can leave the sprite green.
  const royalFilter = color === 'royal' ? ';filter:url(#mascot-royal)' : '';
  return `<div class="mascot ${color} mood-${mood} ${extra}" style="--mascot-delay:-${phase * .7}s${royalFilter}" role="img" aria-label="${person ? escape(person.plant) : 'Une petite pousse'}, ${mood === 'happy' ? 'en pleine forme' : mood === 'sad' ? 'un peu raplapla' : 'prête pour le défi'}"></div>`;
}
function badge() {
  const labels = { local: 'Sur cet appareil', connecting: 'Connexion au jardin…', shared: 'Jardin partagé', offline: 'Hors connexion', pending: 'Envoi en cours…', error: 'Connexion interrompue' };
  return `<span class="connection ${connection}" title="${connection === 'local' ? 'Tes résultats sont sauvegardés dans ce navigateur.' : 'Les résultats du jardin sont partagés entre les complices.'}"><span></span>${labels[connection]}</span>`;
}
function header(home = false) {
  return `<header class="site-header"><div class="header-inner"><button class="brand" data-action="home" aria-label="NSOD'OD, choisir un profil"><span class="brand-mark">${icon('sprout')}</span><span>NSOD'OD<small>LE DÉFI QUI FAIT POUSSER</small></span></button>${home ? '<span class="home-badge">13 jours <span>·</span> 4 complices</span>' : `<div class="header-actions"><button class="invite-button" data-action="invite" aria-label="Inviter mes complices">${icon('link')}<span>Inviter mes complices</span></button><button class="profile-button" data-action="profiles" aria-label="Changer de profil, actuellement ${selected.name}"><span class="avatar ${profileColor(state, selected.id)}">${selected.name[0]}</span><span>${selected.name}</span>${icon('chevron')}</button></div>`}</div></header>`;
}
function footer() {
  return `<footer class="site-footer"><p>Designé et mis en ligne par Abdennour</p><p>No Sugar Or Die of Diabetes</p></footer>`;
}
function challengeRules(showHeading = true) {
  return `<section class="challenge-rules" aria-label="Les règles du défi">
    ${showHeading ? '<h2>Les règles du défi</h2>' : ''}
    <dl>
      <div><dt>Pas de sucres ajoutés</dt><dd>Du 29 novembre au 11 décembre, pas de sucre blanc ou roux, miel, sirops, bonbons, biscuits, pâtisseries ni boissons sucrées. Regardez la liste des ingrédients : la ligne « dont sucres » inclut aussi les sucres naturellement présents.</dd></div>
      <div><dt>Pas de produits ultra-transformés</dt><dd>On écarte aussi les sodas light, snacks aromatisés, nuggets industriels ou nouilles instantanées, même sans sucre. Un aliment emballé, en conserve ou surgelé n’est pas automatiquement ultra-transformé : privilégiez les ingrédients simples.</dd></div>
      <div><dt>Les fruits restent</dt><dd>Les fruits entiers gardent leur place dans vos repas et collations. Leurs sucres naturels ne font pas échouer le défi. Préférez-les aux jus, et gardez l’eau comme boisson habituelle.</dd></div>
      <div><dt>Les glucides aussi</dt><dd>Pâtes nature, riz, pain simple, pommes de terre et légumineuses sont les bienvenus : ils apportent de l’énergie. Variez les sources, avec des versions complètes ou semi-complètes selon vos goûts. Le défi ne consiste pas à supprimer les glucides.</dd></div>
      <div><dt>Un bilan chaque jour</dt><dd>Gardez des repas suffisants, selon votre faim et vos besoins. Un écart se note simplement, sans sauter de repas pour compenser. Chaque journée respectant les deux règles vaut un point, jusqu’à treize ; les égalités partagent la même place.</dd></div>
    </dl>
    <p class="rules-sources">Liens utiles : <a href="https://www.mangerbouger.fr/manger-mieux/s-informer-sur-les-produits-qu-on-achete/comprendre-les-informations-nutritionnelles-et-les-etiquettes/les-aliments-ultra-transformes-pourquoi-moins-en-manger" target="_blank" rel="noopener noreferrer">produits ultra-transformés</a> · <a href="https://www.mangerbouger.fr/l-essentiel/les-recommandations-sur-l-alimentation-l-activite-physique-et-la-sedentarite/reduire/reduire-les-boissons-sucrees-aliments-gras-sucres-sales-et-ultra-transformes" target="_blank" rel="noopener noreferrer">fruits et boissons</a> · <a href="https://www.mangerbouger.fr/l-essentiel/les-recommandations-sur-l-alimentation-l-activite-physique-et-la-sedentarite/aller-vers/aller-vers-les-feculents-complets" target="_blank" rel="noopener noreferrer">féculents</a></p>
  </section>`;
}
function home() {
  return `<div class="home-screen"><main id="main" class="minimal-home">
    <h1 class="visually-hidden">Choisir son profil</h1>
    <section class="home-profiles" aria-label="Les quatre participants">
      ${PEOPLE.map(person => {
        const { mood } = personStats(state, person.id);
        const label = mood === 'happy' ? 'En pleine forme' : mood === 'sad' ? 'Un peu raplapla' : person.id === 'abdennour' ? 'Prêt pour le défi' : 'Prête pour le défi';
        return `<button class="home-profile" data-action="select" data-person="${person.id}" aria-label="Ouvrir le profil de ${person.name}, ${label.toLowerCase()}">
          <span class="home-mascot-scene">${mascot(person, mood)}</span>
          <strong>${person.name}</strong><span class="home-profile-state">${label}</span>
        </button>`;
      }).join('')}
    </section>
  </main>${footer()}<div class="home-rules-toggle"><button class="rules-toggle" data-action="toggle-home-rules" aria-expanded="${homeRulesOpen}" aria-controls="home-rules">Les règles du défi ${icon('chevron')}</button></div></div>
  <section id="home-rules" class="home-rules-section" aria-label="Règles du défi" tabindex="-1" ${homeRulesOpen ? '' : 'hidden'}>${challengeRules()}<button class="text-button" data-action="close-home-rules">Revenir aux profils</button></section>`;
}
function extensionVote() {
  if (!['final', 'finished'].includes(challengePhase(state))) return '';
  const summary = voteSummary(state);
  const choice = state.votes?.[selected.id];
  const disabled = busy || !store || ['connecting', 'offline', 'pending', 'error'].includes(connection);
  const decision = summary.decision === 'extend' ? 'La majorité souhaite prolonger. Choisissez ensemble la durée de la suite.' : summary.decision === 'stop' ? 'La majorité souhaite terminer ici. Bravo pour ce défi !' : summary.decision === 'tie' ? 'Deux voix de chaque côté. Discutez ensemble de la suite.' : `Il reste ${summary.remaining} ${summary.remaining > 1 ? 'votes' : 'vote'} avant de connaître le choix du groupe.`;
  return `<section class="extension-vote panel" aria-labelledby="vote-title">
    <div class="card-heading"><div><span class="eyebrow">ET APRÈS CE DÉFI ?</span><h2 id="vote-title">On prolonge le défi ?</h2></div></div>
    <p>Chacun donne son avis. Un vote par personne, modifiable à tout moment.</p>
    <div class="vote-buttons" role="group" aria-label="Ton vote pour la suite"><button class="vote-button" data-action="vote" data-vote="yes" aria-pressed="${choice === 'yes'}" ${disabled ? 'disabled' : ''}>${icon('check')} Prolonger</button><button class="vote-button" data-action="vote" data-vote="no" aria-pressed="${choice === 'no'}" ${disabled ? 'disabled' : ''}>${icon('close')} S’arrêter ici</button></div>
    <p>${choice ? `Ton vote : ${choice === 'yes' ? 'prolonger' : 's’arrêter ici'}. Tu peux changer d’avis.` : 'Choisis une option pour enregistrer ton vote.'}</p>
    <div class="vote-tally" aria-live="polite"><strong>${summary.yes} pour · ${summary.no} contre</strong><span>${summary.total} / 4 votes</span></div>
    <ul class="vote-participants">${PEOPLE.map(person => `<li><span>${person.name}</span><span>${state.votes?.[person.id] === 'yes' ? 'Pour' : state.votes?.[person.id] === 'no' ? 'Contre' : 'Pas encore voté'}</span></li>`).join('')}</ul>
    <p class="vote-result" role="status">${decision}</p>
  </section>`;
}
function mealDialog(typeId) {
  const type = MEAL_TYPES.find(item => item.id === typeId);
  if (!type || !selected) return;
  const meal = state.meals?.[mealKey(selected.id, activeDay, typeId)];
  mealDraft = { participantId: selected.id, day: activeDay, type: typeId };
  openDialog(`<h2>${type.emoji} ${type.label}</h2><p>${escape(selected.name)} · ${dateLabel(addDays(state.startDate, activeDay), { weekday: 'long' })}</p><form id="meal-form"><label class="meal-label" for="meal-text">Qu’as-tu mangé et bu ?</label><textarea id="meal-text" name="text" rows="7" required maxlength="2000" placeholder="Par exemple : pâtes aux légumes, yaourt nature et eau. Une pomme dans l’après-midi.">${escape(meal?.text || '')}</textarea><p class="meal-help">Texte libre · 2 000 caractères maximum. Pour les collations, tu peux noter plusieurs encas.</p><div id="meal-error" role="alert"></div><div class="dialog-buttons"><button type="button" class="outline-button" data-action="close-dialog">Annuler</button><button type="submit" class="solid-button">Enregistrer</button></div>${meal ? '<button type="button" class="meal-delete" data-action="delete-meal">Supprimer cette note</button>' : ''}</form>`, 'meal');
}
async function submitMeal(event) {
  if (event.target.id !== 'meal-form') return;
  event.preventDefault();
  if (mealBusy || !mealDraft || !store) return;
  const text = dialog.querySelector('#meal-text').value.trim();
  if (!text) { dialog.querySelector('#meal-error').textContent = 'Écris quelques mots sur ton repas.'; return; }
  mealBusy = true;
  const saved = { ...mealDraft, text };
  let success = false;
  dialog.querySelectorAll('button,textarea').forEach(item => { item.disabled = true; });
  try { await store.saveMeal(saved); success = true; dialog.close(); toast('Ton repas est noté dans le carnet.'); }
  catch (error) { dialog.querySelector('#meal-error').textContent = friendlyError(error); }
  finally { mealBusy = false; dialog.querySelectorAll('button,textarea').forEach(item => { item.disabled = false; }); }
  if (success) await requestAnalysis(mealKey(saved.participantId, saved.day, saved.type));
}
async function requestAnalysis(id) {
  if (!store) return;
  // A newly saved revision must be checked even while its previous analysis runs.
  pendingAnalyses.set(id, (pendingAnalyses.get(id) || 0) + 1); render();
  try { await store.api('analyze', { mealId: id }); }
  catch (error) { toast(`Repas sauvegardé. ${friendlyError(error)}`, true); }
  finally {
    const remaining = pendingAnalyses.get(id) - 1;
    if (remaining) pendingAnalyses.set(id, remaining);
    else pendingAnalyses.delete(id);
    render();
  }
}
function adminLoginDialog(error = '') {
  openDialog(`<span class="eyebrow">RÉSERVÉ À ABDENNOUR</span><h2>Le contrôle des repas</h2><p>Connecte-toi pour examiner les alertes. Une analyse seule ne retire jamais de joker.</p><form id="admin-login-form"><label class="meal-label" for="admin-password">Ton mot de passe administrateur</label><input id="admin-password" type="password" autocomplete="current-password" required /><p class="admin-error" role="alert">${escape(error)}</p><div class="dialog-buttons"><button type="button" class="outline-button" data-action="close-dialog">Fermer</button><button type="submit" class="solid-button">Se connecter</button></div></form>`, 'admin');
}
function adminReviewsDialog(error = '') {
  const reviews = adminData?.reviews || [];
  const pending = reviews.filter(item => item.decision === 'pending' && !item.obsolete).length;
  openDialog(`<span class="eyebrow">TON JUGEMENT, LEURS JOKERS</span><h2>Le contrôle des repas</h2><p>${pending} alerte${pending > 1 ? 's' : ''} à juger. Un joker par repas validé, jamais par modification. Deux repas concernés le même jour = deux jokers.</p><div class="admin-toolbar"><button class="outline-button" data-action="admin-refresh" ${adminBusy ? 'disabled' : ''}>Actualiser</button><button class="text-button" data-action="admin-logout" ${adminBusy ? 'disabled' : ''}>Se déconnecter</button></div><p class="admin-error" role="alert">${escape(error)}</p>
    <div class="admin-reviews">${reviews.length ? reviews.map(review => {
      const person = PEOPLE.find(item => item.id === review.participantId);
      const type = MEAL_TYPES.find(item => item.id === review.type);
      return `<article class="admin-review"><div class="review-heading"><strong>${escape(person?.name || '')} · ${escape(type?.label || '')}</strong><span>${dateLabel(addDays(state.startDate, review.day))}</span></div><span class="review-badge">${review.obsolete ? 'Ancienne version · repas modifié ou supprimé' : review.decision === 'accepted' ? 'Validé par toi' : review.decision === 'rejected' ? 'Rejeté par toi' : review.verdict === 'uncertain' ? 'À clarifier' : 'Produit potentiellement interdit'}</span><p class="meal-text">${escape(review.text)}</p><p class="review-reason">${escape(review.reason)}</p>${review.products.length ? `<p class="review-products">À vérifier : ${review.products.map(escape).join(', ')}</p>` : ''}<div class="review-buttons">${review.decision !== 'accepted' && !review.obsolete ? `<button class="solid-button" data-action="admin-decide" data-review="${review.id}" data-decision="accepted" ${adminBusy ? 'disabled' : ''}>Valider · 1 joker</button>` : ''}${review.decision !== 'rejected' ? `<button class="outline-button" data-action="admin-decide" data-review="${review.id}" data-decision="rejected" ${adminBusy ? 'disabled' : ''}>${review.decision === 'accepted' ? 'Annuler ma validation' : 'Rejeter l’alerte'}</button>` : ''}</div></article>`;
    }).join('') : '<p class="admin-empty">Aucune alerte pour le moment. Les repas sans problème signalé ne demandent pas de jugement.</p>'}</div>
    ${adminData?.unchecked?.length ? `<h3 class="unchecked-heading">Repas sans analyse terminée</h3><div class="admin-reviews">${adminData.unchecked.map(meal => `<article class="admin-review"><strong>${escape(PEOPLE.find(person => person.id === meal.participantId)?.name || '')} · ${escape(MEAL_TYPES.find(type => type.id === meal.type)?.label || '')} · ${dateLabel(addDays(state.startDate, meal.day))}</strong><p class="meal-text">${escape(meal.text)}</p><button class="outline-button" data-action="admin-analyze" data-meal="${meal.mealId}" ${adminBusy ? 'disabled' : ''}>Relancer l’analyse</button></article>`).join('')}</div>` : ''}
    <p class="meal-help">Les versions modifiées ne peuvent plus être validées. Une validation passée reste comptée si le repas est édité ou supprimé ; tu peux l’annuler ici. Les dépassements des trois jokers sont signalés sans toucher au bilan.</p>`, 'admin');
}
async function refreshAdmin() {
  try { adminData = await store.api('admin', { action: 'list' }); adminReviewsDialog(); }
  catch (error) { adminData = null; adminLoginDialog(friendlyError(error)); }
}
async function loginAdmin(event) {
  if (event.target.id !== 'admin-login-form') return;
  event.preventDefault();
  if (adminBusy || !store) return;
  const password = dialog.querySelector('#admin-password').value;
  dialog.querySelector('#admin-password').value = '';
  adminBusy = true; dialog.querySelectorAll('button,input').forEach(item => { item.disabled = true; });
  try { await store.api('admin', { action: 'login', password }); adminBusy = false; await refreshAdmin(); }
  catch (error) { adminLoginDialog(friendlyError(error)); }
  finally { adminBusy = false; }
}
const TABS = [
  { id: 'meals', label: 'Carnet', icon: 'meal' },
  { id: 'calendar', label: 'Calendrier', icon: 'calendar' },
  { id: 'today', label: 'Aujourd’hui', icon: 'sprout' },
  { id: 'ranking', label: 'Classement', icon: 'trophy' },
  { id: 'rules', label: 'Règles', icon: 'book' },
];
function tabBar() {
  return `<nav class="tab-bar" aria-label="Sections du jardin">${TABS.map(tab => `<button class="tab ${tab.id === 'today' ? 'tab-main' : ''} ${page === tab.id ? 'active' : ''}" data-action="navigate" data-page="${tab.id}" ${page === tab.id ? 'aria-current="page"' : ''}><span class="tab-icon">${icon(tab.icon)}</span><span class="tab-label">${tab.label}</span></button>`).join('')}</nav>`;
}
function banner() {
  return `${['offline', 'pending', 'error'].includes(connection) ? `<div class="connection-banner" role="status">${icon('info')}${connection === 'error' ? 'La connexion au jardin est interrompue. Recharge cette page pour réessayer.' : connection === 'pending' ? 'Ta modification attend sa confirmation. Garde cette page ouverte pendant l’envoi.' : 'Le jardin partagé est momentanément hors connexion. Les bilans seront disponibles quand la connexion reviendra.'}${connection === 'error' ? '<button class="outline-button" data-action="retry">Réessayer</button>' : ''}</div>` : ''}`;
}
const offline = () => busy || !store || ['connecting', 'offline', 'pending', 'error'].includes(connection);
function pageTitle(title, aside = '') {
  return `<header class="page-head"><h1>${title}</h1>${aside}</header>${banner()}`;
}
function moodCopy(stats, status) {
  if (status === 'success') return [`${selected.plant} rayonne`, 'Bilan du jour enregistré. Bravo !'];
  if (status === 'failure') return [`${selected.plant} reprend son souffle`, 'Un écart n’efface pas tes victoires.'];
  if (stats.mood === 'happy') return [`${selected.plant} est en pleine forme`, 'Alors, cette journée sans sucre ?'];
  if (stats.mood === 'sad') return [`${selected.plant} a besoin de douceur`, 'Une victoire aujourd’hui lui rendra le sourire.'];
  return [`${selected.plant} est prête à grandir`, 'Alors, cette journée sans sucre ?'];
}
function resultButtons(day, status, compact = false) {
  const disabled = offline();
  return `<div class="choice-buttons ${compact ? 'compact' : ''}"><button class="choice success ${status === 'success' ? 'chosen' : ''}" data-action="record" data-status="success" data-day="${day}" aria-pressed="${status === 'success'}" ${disabled ? 'disabled' : ''}>${icon('check')}<span>J’ai tenu</span></button><button class="choice failure ${status === 'failure' ? 'chosen' : ''}" data-action="record" data-status="failure" data-day="${day}" aria-pressed="${status === 'failure'}" ${disabled ? 'disabled' : ''}>${icon('heart')}<span>J’ai craqué</span></button></div>`;
}
function todayView(stats, index) {
  const color = profileColor(state, selected.id);
  const live = index >= 0 && index < DAYS;
  const status = live ? stats.statuses[index] : null;
  const mood = status === 'success' ? 'happy' : status === 'failure' ? 'sad' : stats.mood;
  const [title, line] = live ? moodCopy(stats, status) : index < 0
    ? [`Départ ${index === -1 ? 'demain' : `dans ${-index} jours`}`, `Le défi commence le ${dateLabel(state.startDate, { weekday: 'long', day: 'numeric', month: 'long' })}.`]
    : ['Défi terminé', `${stats.successes} jour${stats.successes > 1 ? 's' : ''} réussi${stats.successes > 1 ? 's' : ''} sur ${DAYS}. Bravo d’avoir joué le jeu !`];
  const when = live ? `Jour ${index + 1} / ${DAYS} · ${dateLabel(addDays(state.startDate, index), { weekday: 'long', day: 'numeric', month: 'long' })}` : `${dateLabel(state.startDate)} — ${dateLabel(addDays(state.startDate, DAYS - 1))}`;
  const vote = ['final', 'finished'].includes(challengePhase(state)) ? `<button class="link-chip" data-action="navigate" data-page="calendar">${icon('people')} ${state.votes?.[selected.id] ? 'Voir le vote du groupe' : 'Voter pour la suite'}</button>` : '';
  // Past days without a result stay editable: point to the first one so a forgotten day is easy to fill in.
  const missed = stats.statuses.map((value, d) => d < index && !value ? d : null).filter(d => d !== null);
  const reminder = missed.length ? `<button class="missed-day" data-action="fill-day" data-day="${missed[0]}">${icon('calendar')}<span>${missed.length > 1 ? `${missed.length} jours oubliés, dont le` : 'Jour oublié :'} <strong>${dateLabel(addDays(state.startDate, missed[0]), { weekday: 'long', day: 'numeric', month: 'long' })}</strong></span><span class="missed-day-cta">Renseigner</span></button>` : '';
  return `${banner()}${reminder}<section class="hero ${color}" aria-labelledby="hero-title">
    <div class="hero-meta"><span>${when}</span>${badge()}</div>
    <div class="hero-stage">${mascot(selected, mood, 'hero-mascot')}</div>
    <h1 id="hero-title">${title}</h1>
    <p class="hero-line">${line}</p>
    ${live ? resultButtons(index, status) : index < 0 ? `<button class="link-chip" data-action="navigate" data-page="rules">${icon('book')} Relire les règles</button>` : ''}
    <div class="hero-foot"><span><strong>${stats.successes}</strong>/${DAYS} réussis</span><span>${icon('fire')}<strong>${stats.streak}</strong> de suite</span>${status ? `<button class="text-button" data-action="undo" data-day="${index}" ${offline() ? 'disabled' : ''}>Effacer</button>` : vote}</div>
  </section>`;
}
function calendarView(stats, index) {
  const day = Math.max(0, Math.min(activeDay, DAYS - 1));
  const status = stats.statuses[day];
  const future = day > index;
  const cells = Array.from({ length: DAYS }, (_, d) => {
    const result = stats.statuses[d];
    const isFuture = d > index;
    return `<button class="cal-day ${result || ''} ${isFuture ? 'future' : ''} ${d === day ? 'selected' : ''} ${d === index ? 'today' : ''}" data-action="day" data-day="${d}" aria-pressed="${d === day}" aria-label="Jour ${d + 1}, ${dateLabel(addDays(state.startDate, d), { weekday: 'long', day: 'numeric', month: 'long' })}, ${result === 'success' ? 'réussi' : result === 'failure' ? 'craqué' : isFuture ? 'à venir' : 'à renseigner'}"><small>${dateLabel(addDays(state.startDate, d), { weekday: 'narrow', day: undefined, month: undefined })}</small><span>${result === 'success' ? icon('check') : result === 'failure' ? icon('heart') : dateLabel(addDays(state.startDate, d), { day: 'numeric', month: undefined })}</span></button>`;
  }).join('');
  return `${pageTitle('Mon calendrier', `<span class="head-chip">${stats.successes} ✓ · ${stats.failures} ✗ · ${DAYS - stats.recorded} sans bilan</span>`)}
    <section class="card cal-card"><div class="cal-grid">${cells}</div>
      <div class="cal-legend"><span><i class="success"></i>Tenu</span><span><i class="failure"></i>Craqué</span><span><i></i>Sans bilan</span></div></section>
    <section class="card day-detail"><div class="row-between"><strong>Jour ${day + 1} · ${dateLabel(addDays(state.startDate, day), { weekday: 'long', day: 'numeric', month: 'long' })}</strong>${status ? `<span class="pill ${status}">${status === 'success' ? 'Tenu' : 'Craqué'}</span>` : ''}</div>
      ${future ? `<p class="muted-line">${icon('lock')} Cette journée n’a pas encore commencé.</p>` : `${resultButtons(day, status, true)}${status ? `<button class="text-button" data-action="undo" data-day="${day}" ${offline() ? 'disabled' : ''}>Effacer ce bilan</button>` : '<p class="muted-line">Un oubli ? Les jours passés se renseignent ici.</p>'}`}
    </section>${extensionVote()}`;
}
function mealsView() {
  const index = dayIndex(state.startDate);
  if (index < 0) return `${pageTitle('Mon carnet')}<section class="card"><p class="muted-line">${icon('lock')} Le carnet ouvre le ${dateLabel(state.startDate, { day: 'numeric', month: 'long' })}.</p></section>`;
  const day = Math.max(0, Math.min(activeDay, index, DAYS - 1));
  const disabled = offline() || day > index;
  const mine = state.jokerCounts?.[selected.id]?.confirmed || 0;
  const chips = Array.from({ length: Math.min(index, DAYS - 1) + 1 }, (_, d) => `<button class="chip ${d === day ? 'active' : ''}" data-action="day" data-day="${d}" aria-pressed="${d === day}">${d === index ? 'Auj.' : dateLabel(addDays(state.startDate, d), { weekday: 'short', day: 'numeric', month: undefined })}</button>`).reverse().join('');
  const rows = MEAL_TYPES.map(type => {
    const id = mealKey(selected.id, day, type.id);
    const meal = state.meals?.[id];
    const status = meal && state.analysisStates?.[id]?.mealVersion === meal.version ? state.analysisStates[id]?.status : null;
    const analyzing = pendingAnalyses.has(id) || status === 'pending';
    const caption = !meal ? '' : analyzing ? '⏳ Analyse…' : status === 'done' ? '✓ Analysé' : status === 'error' ? 'Analyse indisponible' : '';
    return `<li class="meal-row ${meal ? 'filled' : ''}"><button class="meal-main" data-action="edit-meal" data-type="${type.id}" ${disabled ? 'disabled' : ''}><span class="meal-emoji" aria-hidden="true">${type.emoji}</span><span class="meal-body"><strong>${type.label}</strong><span>${meal ? escape(meal.text) : 'Ajouter'}</span></span>${meal ? '' : `<span class="meal-plus">${icon('plus')}</span>`}</button>${caption || (meal && status !== 'done') ? `<div class="meal-meta"><small>${caption}</small>${meal && status !== 'done' ? `<button class="text-button" data-action="analyze-meal" data-meal="${id}" ${disabled || pendingAnalyses.has(id) ? 'disabled' : ''}>${analyzing ? 'Vérifier' : 'Analyser'}</button>` : ''}</div>` : ''}</li>`;
  }).join('');
  return `${pageTitle('Mon carnet', `<span class="head-chip" title="Jokers utilisés">${Array.from({ length: 3 }, (_, i) => `<i class="joker ${i < mine ? 'used' : ''}">✦</i>`).join('')} ${Math.max(0, 3 - mine)} joker${3 - mine > 1 ? 's' : ''}</span>`)}
    <div class="chip-row" role="group" aria-label="Jour du carnet">${chips}</div>
    <ul class="card meal-list">${rows}</ul>
    <p class="fine-print">Chaque repas est relu par GPT‑6 Luna ; seul Abdennour peut valider une alerte, qui consomme alors un joker. Ton bilan reste à faire toi-même.</p>
    ${selected.id === 'abdennour' ? '<button class="link-chip" data-action="admin-open">🔐 Mon espace de contrôle</button>' : ''}`;
}
function rankingView() {
  const rows = ranking(state);
  const total = rows.reduce((sum, person) => sum + person.successes, 0);
  return `${pageTitle('Classement', `<span class="head-chip">${icon('sprout')} ${total} / ${PEOPLE.length * DAYS} ensemble</span>`)}
    <ol class="card rank-list">${rows.map(person => `<li class="rank-item ${person.id === selected.id ? 'is-you' : ''}"><span class="rank-pos ${person.rank === 1 && person.successes ? 'first' : ''}">${person.rank || '–'}</span><span class="rank-avatar ${profileColor(state, person.id)}">${mascot(person, person.mood)}</span><div class="rank-info"><div class="row-between"><strong>${person.name}${person.id === selected.id ? ' <small>(toi)</small>' : ''}</strong><span class="rank-points"><strong>${person.successes}</strong>/${DAYS}</span></div><div class="bar"><span style="width:${person.successes / DAYS * 100}%"></span></div><small>${person.failures} craqué${person.failures > 1 ? 's' : ''}${person.streak > 1 ? ` · ${person.streak} de suite 🔥` : ''}${person.best > 1 ? ` · record ${person.best}` : ''}</small></div></li>`).join('')}</ol>
    <p class="fine-print">À égalité, même place. Un jour sans bilan ne compte pas comme un échec.</p>`;
}
function rulesView() {
  const rules = [
    ['🍬', 'Pas de sucres ajoutés', 'Pas de sucre blanc ou roux, miel, sirops, bonbons, biscuits, pâtisseries ni boissons sucrées. Lisez les ingrédients : la ligne « dont sucres » inclut aussi les sucres naturels.'],
    ['🏭', 'Pas d’ultra-transformés', 'Sodas light, snacks aromatisés, nuggets industriels ou nouilles instantanées sont exclus, même sans sucre. Un aliment en conserve ou surgelé n’est pas forcément ultra-transformé.'],
    ['🍎', 'Les fruits restent', 'Les fruits entiers sont autorisés. Préférez-les aux jus, et gardez l’eau comme boisson habituelle.'],
    ['🍝', 'Les féculents aussi', 'Pâtes nature, riz, pain simple, pommes de terre et légumineuses sont les bienvenus. Le défi ne supprime pas les glucides.'],
    ['✅', 'Un bilan par jour', 'Chaque journée qui respecte les deux règles vaut un point, jusqu’à 13. Un écart se note simplement, sans sauter de repas pour compenser.'],
  ];
  return `${pageTitle('Règles', `<span class="head-chip">${dateLabel(state.startDate)} → ${dateLabel(addDays(state.startDate, DAYS - 1))}</span>`)}
    <div class="card rule-list">${rules.map(([emoji, title, text], i) => `<details ${i < 2 ? 'open' : ''}><summary><span aria-hidden="true">${emoji}</span>${title}</summary><p>${text}</p></details>`).join('')}</div>
    <p class="fine-print">13 jours, du ${dateLabel(state.startDate, { day: 'numeric', month: 'long' })} au ${dateLabel(addDays(state.startDate, DAYS - 1), { day: 'numeric', month: 'long' })}. Le dernier jour, chacun vote pour prolonger ou s’arrêter. Liens utiles : <a href="https://www.mangerbouger.fr/manger-mieux/s-informer-sur-les-produits-qu-on-achete/comprendre-les-informations-nutritionnelles-et-les-etiquettes/les-aliments-ultra-transformes-pourquoi-moins-en-manger" target="_blank" rel="noopener noreferrer">ultra-transformés</a> · <a href="https://www.mangerbouger.fr/l-essentiel/les-recommandations-sur-l-alimentation-l-activite-physique-et-la-sedentarite/aller-vers/aller-vers-les-feculents-complets" target="_blank" rel="noopener noreferrer">féculents</a></p>`;
}
function appView() {
  const index = dayIndex(state.startDate);
  const stats = personStats(state, selected.id);
  const content = page === 'meals' ? mealsView() : page === 'calendar' ? calendarView(stats, index) : page === 'ranking' ? rankingView() : page === 'rules' ? rulesView() : todayView(stats, index);
  return `${header()}<main id="main" class="app-main page-${page}">${content}</main>${tabBar()}`;
}
function render() {
  const focused = document.activeElement?.closest('[data-action]');
  const focusAction = focused?.dataset.action;
  const focusDay = focused?.dataset.day;
  const focusStatus = focused?.dataset.status;
  const focusPerson = focused?.dataset.person;
  const focusPage = focused?.dataset.page;
  const focusVote = focused?.dataset.vote;
  if (fatalError) {
    root.innerHTML = `${header(true)}<main id="main" class="error-page"><span>🌱</span><h1>Le jardin a besoin d’un instant.</h1><p>${escape(fatalError)}</p><button class="solid-button" data-action="retry">${icon('refresh')} Réessayer</button></main>`;
    return;
  }
  root.innerHTML = !selected ? home() : appView();
  if (focusAction) {
    const candidate = Array.from(root.querySelectorAll('[data-action]')).find(element => element.dataset.action === focusAction && element.dataset.day === focusDay && element.dataset.status === focusStatus && element.dataset.person === focusPerson && element.dataset.page === focusPage && element.dataset.vote === focusVote);
    candidate?.focus({ preventScroll: true });
  }
  if (dialog.open && dialog.dataset.view === 'settings') {
    dialog.querySelector('[data-action="save-color"]').disabled = settingsBusy || !store || ['connecting', 'offline', 'pending', 'error'].includes(connection);
  }
}
function toast(message, error = false) {
  clearTimeout(toastTimer);
  const element = document.querySelector('#toast');
  element.innerHTML = `${icon(error ? 'info' : 'check')}<span>${escape(message)}</span>`;
  element.className = `visible ${error ? 'error' : ''}`;
  toastTimer = setTimeout(() => { element.className = ''; }, error ? 6500 : 4000);
}
function openDialog(content, view = '') {
  dialog.dataset.view = view;
  dialog.innerHTML = `<button class="dialog-close" aria-label="Fermer" data-action="close-dialog" ${settingsBusy ? 'disabled' : ''}>${icon('close')}</button>${content}`;
  const heading = dialog.querySelector('h2');
  heading.id = 'dialog-title';
  heading.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', heading.id);
  if (!dialog.open) dialog.showModal();
  heading.focus({ preventScroll: true });
}
function profilesDialog() {
  openDialog(`<span class="eyebrow">CHACUN SA PETITE POUSSE</span><h2>Qui entre au jardin ?</h2><div class="dialog-profiles">${PEOPLE.map(person => `<button class="dialog-profile ${profileColor(state, person.id)} ${person.id === selected?.id ? 'current' : ''}" data-action="select" data-person="${person.id}">${mascot(person, personStats(state, person.id).mood)}<strong>${person.name}</strong>${person.id === selected?.id ? icon('check') : ''}</button>`).join('')}</div><button class="profile-settings-link" data-action="settings">${icon('settings')} Paramètres de mon profil</button>`);
}
function settingsDialog(resetDraft = true) {
  if (!selected) return;
  if (resetDraft) colorDraft = profileColor(state, selected.id);
  const mood = personStats(state, selected.id).mood;
  openDialog(`<h2>Paramètres de ${selected.name}</h2><p>Choisis la couleur de ta mascotte.</p><div class="settings-mascot">${mascot(selected, mood, '', colorDraft)}</div><div class="color-options" role="group" aria-label="Couleur de la mascotte">${COLORS.map(color => `<button class="color-option ${colorDraft === color.id ? 'chosen' : ''}" data-action="choose-color" data-color="${color.id}" aria-pressed="${colorDraft === color.id}" ${settingsBusy ? 'disabled' : ''}><span class="color-swatch swatch-${color.id}" aria-hidden="true">${colorDraft === color.id ? icon('check') : ''}</span>${color.label}</button>`).join('')}</div><div class="dialog-buttons"><button class="outline-button" data-action="close-dialog" ${settingsBusy ? 'disabled' : ''}>Annuler</button><button class="solid-button" data-action="save-color" ${settingsBusy || !store || ['connecting', 'offline', 'pending', 'error'].includes(connection) ? 'disabled' : ''}>${settingsBusy ? 'Enregistrement…' : 'Enregistrer'}</button></div>`, 'settings');
}
function inviteDialog() {
  if (store?.mode !== 'shared') {
    openDialog(`<span class="dialog-feature-icon">${icon('people')}</span><h2>Un jardin à partager.</h2><p>Le partage n’est pas encore activé sur ce site. Pour le moment, les résultats sont sauvegardés sur cet appareil.</p><p class="dialog-note">Une fois le jardin connecté, vous pourrez noter vos bilans depuis vos propres téléphones.</p><button class="solid-button full-width" data-action="close-dialog">Compris</button>`);
    return;
  }
  openDialog(`<span class="dialog-feature-icon">${icon('people')}</span><h2>Plus on est de pousses…</h2><p>Envoie ce lien à tes trois complices. Chacun choisit son prénom et rejoint le même jardin.</p><label class="invite-label" for="invite-url">Le lien de votre jardin</label><input id="invite-url" class="invite-input" type="text" readonly value="${escape(store.inviteURL)}"/><button class="solid-button full-width" data-action="copy-invite">${icon('link')} Copier le lien</button><p class="dialog-note">Gardez ce lien entre vous : il permet de consulter et modifier les quatre profils.</p>`);
}
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#bedf65', '#f6b989', '#c4b2f3', '#eeaabd'];
  const container = document.createElement('div');
  container.className = 'confetti';
  container.setAttribute('aria-hidden', 'true');
  container.innerHTML = Array.from({ length: 28 }, (_, index) => `<i style="--x:${(index * 37) % 100}%;--r:${index * 63}deg;--delay:${index % 5 * .04}s;background:${colors[index % colors.length]}"></i>`).join('');
  document.body.append(container);
  setTimeout(() => container.remove(), 1800);
}
async function record(status) {
  if (busy || !store || !selected) return;
  const entry = { participantId: selected.id, day: activeDay, status };
  const previous = state.entries[entryKey(entry.participantId, entry.day)]?.status;
  if (previous === status) { toast('Ce bilan est déjà enregistré.'); return; }
  busy = true; render();
  try {
    await store.save(entry);
    toast(status === 'success' ? 'Une petite victoire de plus. Ça pousse !' : 'Bilan enregistré. Demain est un nouveau jour.');
    if (status === 'success') celebrate();
  } catch (error) { toast(friendlyError(error), true); }
  finally { busy = false; render(); }
}
function friendlyError(error) {
  if (error.code?.includes('permission-denied')) return 'L’accès au jardin est refusé. Vérifie la configuration du partage et réessaie.';
  if (error.code?.includes('network') || error.code?.includes('unavailable')) return 'Le jardin ne répond pas. Vérifie ta connexion et réessaie.';
  if (error.code?.includes('operation-not-allowed')) return 'Le partage n’est pas complètement activé. La connexion anonyme doit être autorisée.';
  return error.code ? 'La connexion au jardin a échoué. Vérifie la configuration du partage et réessaie.' : error.message || 'Le bilan n’a pas pu être enregistré. Réessaie.';
}
async function onAction(event) {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  switch (button.dataset.action) {
    case 'analyze-meal': await requestAnalysis(button.dataset.meal); break;
    case 'admin-open': case 'admin-refresh': if (!adminBusy) await refreshAdmin(); break;
    case 'admin-logout':
      try { await store.api('admin', { action: 'logout' }); adminData = null; adminLoginDialog(); } catch (error) { toast(friendlyError(error), true); }
      break;
    case 'admin-decide': case 'admin-analyze': {
      if (adminBusy || !store) return;
      const action = button.dataset.action;
      const payload = action === 'admin-decide' ? { action: 'decide', reviewId: button.dataset.review, decision: button.dataset.decision } : { mealId: button.dataset.meal };
      adminBusy = true; adminReviewsDialog();
      let message = '';
      try { await store.api(action === 'admin-decide' ? 'admin' : 'analyze', payload); }
      catch (error) { message = friendlyError(error); }
      finally { adminBusy = false; }
      try { adminData = await store.api('admin', { action: 'list' }); adminReviewsDialog(message); }
      catch (error) { adminLoginDialog(friendlyError(error)); }
      break;
    }
    case 'edit-meal': mealDialog(button.dataset.type); break;
    case 'delete-meal': {
      if (mealBusy || !mealDraft || !store) return;
      mealBusy = true;
      dialog.querySelectorAll('button,textarea').forEach(item => { item.disabled = true; });
      try { await store.removeMeal(mealDraft.participantId, mealDraft.day, mealDraft.type); dialog.close(); toast('La note a été supprimée.'); }
      catch (error) { dialog.querySelector('#meal-error').textContent = friendlyError(error); }
      finally { mealBusy = false; dialog.querySelectorAll('button,textarea').forEach(item => { item.disabled = false; }); }
      break;
    }
    case 'home': selected = null; preference('person', null); page = 'today'; homeRulesOpen = false; render(); window.scrollTo(0, 0); break;
    case 'select':
      selected = PEOPLE.find(person => person.id === button.dataset.person);
      if (!selected) return;
      preference('person', selected.id); page = 'today'; activeDay = Math.max(0, Math.min(DAYS - 1, dayIndex(state.startDate)));
      if (dialog.open) dialog.close();
      render(); window.scrollTo(0, 0); document.querySelector('.dashboard-title h1')?.setAttribute('tabindex', '-1'); document.querySelector('.dashboard-title h1')?.focus({ preventScroll: true });
      break;
    case 'navigate': page = PAGES.includes(button.dataset.page) ? button.dataset.page : 'today'; preference('page', page); render(); window.scrollTo(0, 0); break;
    case 'day': activeDay = Number(button.dataset.day); render(); break;
    case 'fill-day': activeDay = Number(button.dataset.day); page = 'calendar'; preference('page', page); render(); window.scrollTo(0, 0); document.querySelector('.day-detail')?.scrollIntoView({ block: 'nearest' }); break;
    case 'profiles': profilesDialog(); break;
    case 'toggle-home-rules':
      homeRulesOpen = !homeRulesOpen; render();
      if (homeRulesOpen) {
        const rules = document.querySelector('#home-rules');
        rules.focus({ preventScroll: true });
        rules.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
      } else window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'close-home-rules': homeRulesOpen = false; render(); window.scrollTo(0, 0); document.querySelector('.rules-toggle')?.focus({ preventScroll: true }); break;
    case 'settings': settingsDialog(); break;
    case 'choose-color':
      if (settingsBusy || !COLORS.some(color => color.id === button.dataset.color)) return;
      colorDraft = button.dataset.color; settingsDialog(false);
      dialog.querySelector(`[data-color="${colorDraft}"]`)?.focus({ preventScroll: true });
      break;
    case 'save-color': {
      if (settingsBusy || !store || !selected) return;
      const personId = selected.id;
      settingsBusy = true; settingsDialog(false);
      try {
        await store.setColor(personId, colorDraft);
        dialog.close(); toast('La couleur de ta mascotte est enregistrée.');
      } catch (error) { toast(friendlyError(error), true); }
      finally { settingsBusy = false; if (dialog.open) settingsDialog(false); render(); }
      break;
    }
    case 'invite': inviteDialog(); break;
    case 'close-dialog': if (!settingsBusy && !mealBusy && !adminBusy) dialog.close(); break;
    case 'record': if (button.dataset.day !== undefined) activeDay = Number(button.dataset.day); await record(button.dataset.status); break;
    case 'vote': {
      if (busy || !store || !selected || !['final', 'finished'].includes(challengePhase(state))) return;
      const personId = selected.id;
      const vote = button.dataset.vote;
      if (!['yes', 'no'].includes(vote) || state.votes?.[personId] === vote) return;
      busy = true; render();
      try { await store.setVote(personId, vote); toast('Ton vote est enregistré.'); }
      catch (error) { toast(friendlyError(error), true); }
      finally { busy = false; render(); }
      break;
    }
    case 'undo':
      if (button.dataset.day !== undefined) activeDay = Number(button.dataset.day);
      openDialog(`<span class="dialog-feature-icon">${icon('refresh')}</span><h2>Effacer ce bilan ?</h2><p>Le jour ${activeDay + 1} de ${selected.name} redeviendra une journée à renseigner. Tu pourras le compléter à nouveau.</p><div class="dialog-buttons"><button class="outline-button" data-action="close-dialog">Garder le bilan</button><button class="solid-button" data-action="confirm-undo">Effacer</button></div>`);
      break;
    case 'confirm-undo':
      if (busy || !store) return;
      dialog.close(); busy = true; render();
      try { await store.remove(selected.id, activeDay); toast('Le bilan a été effacé.'); } catch (error) { toast(friendlyError(error), true); } finally { busy = false; render(); }
      break;
    case 'copy-invite':
      try { await navigator.clipboard.writeText(store.inviteURL); toast('Lien copié. À vous quatre de jouer !'); dialog.close(); }
      catch { document.querySelector('#invite-url')?.select(); toast('Sélectionne et copie le lien affiché.', true); }
      break;
    case 'retry': location.reload(); break;
  }
}
root.addEventListener('click', onAction);
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  const main = document.querySelector('#main');
  main?.setAttribute('tabindex', '-1');
  main?.focus();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog && !settingsBusy && !mealBusy && !adminBusy) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); }
  else onAction(event);
});
dialog.addEventListener('submit', submitMeal);
dialog.addEventListener('submit', loginAdmin);
dialog.addEventListener('cancel', event => { if (settingsBusy || mealBusy || adminBusy) event.preventDefault(); });
window.addEventListener('online', () => { if (store?.mode === 'shared') { connection = 'connecting'; render(); } });
window.addEventListener('offline', () => { if (store?.mode === 'shared') { connection = 'offline'; render(); } });
function updateDay() {
  const today = todayISO();
  if (lastToday === today) return;
  lastToday = today;
  activeDay = Math.max(0, Math.min(DAYS - 1, dayIndex(state.startDate)));
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateDay(); });
setInterval(updateDay, 30000);
render();
try {
  store = await createStore(next => { state = next; render(); }, next => { connection = next; render(); });
  activeDay = Math.max(0, Math.min(DAYS - 1, dayIndex(state.startDate)));
  render();
} catch (error) { fatalError = friendlyError(error); render(); }

// Optional browser standard: expose the same real user actions when supported.
if (document.modelContext?.registerTool) {
  const lifecycle = new AbortController();
  const tools = [
    { name: 'read_nsodod_garden', title: "Lire le jardin NSOD'OD", description: 'Read the 13-day challenge (November 29 to December 11, 2026), profile scores and recorded results.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true }, execute: () => ({ startDate: state.startDate, endDate: addDays(state.startDate, DAYS - 1), selected: selected?.id || null, ranking: ranking(state), votes: state.votes || {}, connection }) },
    { name: 'select_nsodod_profile', title: 'Choisir un profil', description: 'Choose one of the four profiles and open its dashboard. Does not record a result.', inputSchema: { type: 'object', properties: { participantId: { type: 'string', enum: PEOPLE.map(person => person.id) } }, required: ['participantId'], additionalProperties: false }, execute: ({ participantId }) => { const person = PEOPLE.find(item => item.id === participantId); if (!person) throw new Error('Unknown profile'); selected = person; preference('person', person.id); page = 'today'; render(); return { selected: person.id }; } },
  ];
  for (const tool of tools) {
    try { Promise.resolve(document.modelContext.registerTool(tool, { signal: lifecycle.signal })).catch(() => {}); } catch { /* Optional experimental browser capability. */ }
  }
  window.addEventListener('pagehide', () => lifecycle.abort(), { once: true });
}
