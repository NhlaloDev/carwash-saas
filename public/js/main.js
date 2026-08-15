import api, { session, handleUnauthorised } from './api.js';
import { $, $$, icon, initials, escapeHtml, toast, dateOf, pageHeader, emptyState } from './ui.js';
import { define, setNotFound, start, go, currentPath } from './router.js';

import * as board from './views/board.js';
import * as newjob from './views/newjob.js';
import * as jobs from './views/jobs.js';
import * as dashboard from './views/dashboard.js';
import * as mywork from './views/mywork.js';
import * as reports from './views/reports.js';
import * as pricing from './views/pricing.js';
import * as team from './views/team.js';
import * as misc from './views/misc.js';

const viewHost = $('#view');

/**
 * Views bind delegated listeners to the container they are given. If that
 * container survived navigation, every visit would stack another listener and
 * a single tap would fire the handler two or three times. Each route therefore
 * gets a brand-new node, and the old listeners are discarded with the old one.
 */
function freshView() {
  viewHost.replaceChildren();
  const node = document.createElement('div');
  viewHost.appendChild(node);
  return node;
}

/* --------------------------------------------------------------- nav map -- */

const NAV = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard', roles: ['admin', 'supervisor'], tab: true },
  { path: '/board', label: 'Board', icon: 'board', roles: ['admin', 'supervisor'], tab: true },
  { path: '/new', label: 'New job', icon: 'plus', roles: ['admin', 'supervisor'], tab: true },
  { path: '/jobs', label: 'Jobs', icon: 'list', roles: ['admin', 'supervisor'], tab: true },
  { path: '/mywork', label: 'My work', icon: 'me', roles: ['washer'], tab: true },
  { path: '/vehicles', label: 'Vehicles', icon: 'car', roles: ['admin', 'supervisor'], group: 'Records' },
  { path: '/reports', label: 'Reports', icon: 'report', roles: ['admin', 'supervisor'], group: 'Records', tab: true },
  { path: '/pricing', label: 'Services & pricing', icon: 'tag', roles: ['admin', 'supervisor'], group: 'Setup' },
  { path: '/team', label: 'Team', icon: 'team', roles: ['admin', 'supervisor'], group: 'Setup' },
  { path: '/account', label: 'My account', icon: 'me', roles: ['admin', 'supervisor', 'washer'], group: 'Setup', tab: true }
];

const allowed = () => NAV.filter((item) => item.roles.includes(session.user.role));
const homeFor = (role) => (role === 'washer' ? '/mywork' : '/board');

function paintNav() {
  const items = allowed();
  const path = currentPath();

  // side navigation, grouped
  const groups = new Map();
  for (const item of items) {
    const key = item.group || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  $('#sidenav').innerHTML = [...groups.entries()].map(([group, list]) => `
    ${group ? `<div class="sidenav__group">${escapeHtml(group)}</div>` : ''}
    ${list.map((item) => `
      <a href="#${item.path}" ${path.startsWith(item.path) ? 'aria-current="page"' : ''}>
        ${icon(item.icon)} ${escapeHtml(item.label)}
      </a>`).join('')}`).join('');

  // bottom tabs, max five
  const tabs = items.filter((item) => item.tab).slice(0, 5);
  $('#tabbar').innerHTML = tabs.map((item) => `
    <a href="#${item.path}" ${path.startsWith(item.path) ? 'aria-current="page"' : ''}>
      ${icon(item.icon)}<span>${escapeHtml(item.label)}</span>
    </a>`).join('');
}

/* ------------------------------------------------------------- chrome ---- */

function paintChrome() {
  $('#topbar-name').textContent = session.user.name;
  $('#topbar-role').textContent = { admin: 'Owner', supervisor: 'Supervisor', washer: 'Washer' }[session.user.role];
  $('#topbar-initials').textContent = initials(session.user.name);
  $('#topbar-branch').textContent = session.branch?.name || 'SparkBay';
  $('#topbar-date').textContent = dateOf(new Date().toISOString());
}

function wireChrome() {
  const nav = $('#sidenav');
  const scrim = $('#scrim');
  const toggle = $('#nav-toggle');

  const closeDrawer = () => {
    nav.classList.remove('is-open');
    scrim.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };

  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    scrim.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  scrim.addEventListener('click', closeDrawer);
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(); });
  window.addEventListener('hashchange', closeDrawer);

  $('#account-btn').addEventListener('click', () => go('/account'));
}

/* --------------------------------------------------------------- routes -- */

function guard(roles, handler) {
  return async (params) => {
    const view = freshView();

    if (!roles.includes(session.user.role)) {
      view.innerHTML = pageHeader({ title: 'Not available' }) + `
        <div class="card">${emptyState({
          title: 'You do not have access to this',
          message: 'Ask the owner if you need it. In the meantime, here is your work.'
        })}</div>`;
      paintNav();
      return;
    }

    window.scrollTo(0, 0);
    try {
      await handler(view, params);
    } catch (err) {
      view.innerHTML = pageHeader({ title: 'Something went wrong' }) + `
        <div class="card"><div class="card__body">
          <p class="notice notice--error">${escapeHtml(err.message)}</p>
          <p style="margin-top:12px"><button class="btn btn--ghost" id="btn-reload">Reload</button></p>
        </div></div>`;
      const reload = view.querySelector('#btn-reload');
      if (reload) reload.addEventListener('click', () => location.reload());
    }
    paintNav();
  };
}

const MANAGER = ['admin', 'supervisor'];
const EVERYONE = ['admin', 'supervisor', 'washer'];

function registerRoutes() {
  define('/', () => go(homeFor(session.user.role)));
  define('/board', guard(MANAGER, board.render), { teardown: board.teardown });
  define('/new', guard(MANAGER, newjob.render));
  define('/jobs', guard(MANAGER, jobs.render));
  define('/job/:id', guard(EVERYONE, jobs.renderDetail));
  define('/dashboard', guard(MANAGER, dashboard.render));
  define('/mywork', guard(EVERYONE, mywork.render));
  define('/vehicles', guard(MANAGER, misc.renderVehicles));
  define('/reports', guard(MANAGER, reports.render));
  define('/pricing', guard(MANAGER, pricing.render));
  define('/team', guard(MANAGER, team.render));
  define('/account', guard(EVERYONE, misc.renderAccount));
  setNotFound(() => go(homeFor(session.user.role)));
}

/* --------------------------------------------------------------- sign in -- */

function showSignIn(message) {
  $('#app').hidden = true;
  $('#signin').hidden = false;
  const error = $('#signin-error');
  if (message) { error.textContent = message; error.hidden = false; }
}

function wireSignIn() {
  $('#signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const button = form.querySelector('button[type="submit"]');
    const error = $('#signin-error');
    error.hidden = true;
    button.disabled = true;
    button.textContent = 'Signing in…';

    try {
      const result = await api.post('/auth/login', {
        username: form.username.value.trim(),
        password: form.password.value
      });
      session.token = result.token;
      session.user = result.user;
      session.branch = result.branch;
      session.settings = result.settings;
      await launch();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
      button.textContent = 'Sign in';
      form.password.value = '';
    }
  });
}

/* ----------------------------------------------------------------- boot -- */

async function launch() {
  $('#signin').hidden = true;
  $('#app').hidden = false;
  paintChrome();
  paintNav();
  if (!location.hash || location.hash === '#/') location.hash = `#${homeFor(session.user.role)}`;
  await start();
}

async function boot() {
  wireSignIn();
  wireChrome();
  registerRoutes();
  handleUnauthorised(() => showSignIn('Your session expired. Sign in again.'));

  if (!session.token) { showSignIn(); return; }
  try {
    const result = await api.get('/auth/me');
    session.user = result.user;
    session.branch = result.branch;
    session.settings = result.settings;
    await launch();
  } catch {
    showSignIn();
  }
}

boot();
