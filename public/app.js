/* ── Constants ─────────────────────────────────────────────────────────── */
const EXPENSE_CATEGORIES = ['Food','Transport','Shopping','Bills','Rent/Housing','Health','Entertainment','Education','Other'];
const INCOME_CATEGORIES  = ['Salary','Freelance','Gift','Investment','Other'];
const CAT_COLORS = {
  'Food':          '#f97316',
  'Transport':     '#06b6d4',
  'Shopping':      '#a855f7',
  'Bills':         '#ef4444',
  'Rent/Housing':  '#64748b',
  'Health':        '#22c55e',
  'Entertainment': '#f59e0b',
  'Education':     '#6366f1',
  'Other':         '#94a3b8',
  'Salary':        '#22c55e',
  'Freelance':     '#10b981',
  'Gift':          '#ec4899',
  'Investment':    '#0ea5e9',
};

/* ── State ─────────────────────────────────────────────────────────────── */
const state = {
  user:           null,
  token:          null,
  wallets:        [],
  // Wallet detail
  currentWallet:  null,
  currentEntries: [],
  currentTab:     'overview',    // overview | entries | budget
  currentYear:    new Date().getFullYear(),
  currentMonth:   new Date().getMonth() + 1,
  // Entry form
  entryType:      'expense',
  entryWalletId:  null,
  chart:          null,
};

/* ── API helpers ───────────────────────────────────────────────────────── */
const API = {
  async req(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (state.token) opts.headers['Authorization'] = `Bearer ${state.token}`;
    if (body)        opts.body = JSON.stringify(body);
    const res = await fetch('/api' + path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },
  get:    (p)    => API.req('GET',    p),
  post:   (p, b) => API.req('POST',   p, b),
  patch:  (p, b) => API.req('PATCH',  p, b),
  put:    (p, b) => API.req('PUT',    p, b),
  delete: (p)    => API.req('DELETE', p),
};

/* ── Auth persistence ──────────────────────────────────────────────────── */
function loadAuth() {
  const token = localStorage.getItem('jars_token');
  const user  = localStorage.getItem('jars_user');
  if (token && user) {
    state.token = token;
    state.user  = JSON.parse(user);
    return true;
  }
  return false;
}
function saveAuth(token, user) {
  state.token = token;
  state.user  = user;
  localStorage.setItem('jars_token', token);
  localStorage.setItem('jars_user', JSON.stringify(user));
}
function clearAuth() {
  state.token = null;
  state.user  = null;
  localStorage.removeItem('jars_token');
  localStorage.removeItem('jars_user');
}

/* ── Router ────────────────────────────────────────────────────────────── */
function navigate(hash) {
  window.location.hash = hash;
}
function getRoute() {
  const h = window.location.hash.replace('#', '') || '/';
  return h;
}
function matchRoute(pattern, route) {
  const pp = pattern.split('/').filter(Boolean);
  const rp = route.split('/').filter(Boolean);
  if (pp.length !== rp.length) return null;
  const params = {};
  for (let i = 0; i < pp.length; i++) {
    if (pp[i].startsWith(':')) params[pp[i].slice(1)] = rp[i];
    else if (pp[i] !== rp[i]) return null;
  }
  return params;
}

async function router() {
  const route = getRoute();

  if (!state.user) {
    if (route === '/register') { renderRegister(); return; }
    renderLogin();
    return;
  }

  let m;
  if (route === '/' || route === '') {
    await renderHome();
  } else if ((m = matchRoute('/wallet/:id', route))) {
    await renderWalletDetail(parseInt(m.id));
  } else if ((m = matchRoute('/wallet/:id/settings', route))) {
    await renderWalletSettings(parseInt(m.id));
  } else {
    navigate('/');
  }
}

window.addEventListener('hashchange', router);

/* ── Toast ─────────────────────────────────────────────────────────────── */
function showToast(msg, duration = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), duration);
}

/* ── Render helpers ────────────────────────────────────────────────────── */
const app = () => document.getElementById('app');

function fmt(n) {
  return Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(d) {
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function monthName(y, m) {
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
function catColor(cat) { return CAT_COLORS[cat] || '#94a3b8'; }
function initials(name) { return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(); }

/* ── Auth screens ──────────────────────────────────────────────────────── */
function renderLogin() {
  app().innerHTML = `
    <div class="auth-screen">
      <div class="auth-logo">
        <span class="logo-icon">🫙</span>
        <h1>Jars</h1>
        <p>Budget tracker for couples & individuals</p>
      </div>
      <form class="auth-form" id="login-form">
        <div id="login-error" class="error-msg" style="display:none"></div>
        <div class="field">
          <label>Username</label>
          <input type="text" id="login-username" placeholder="yourname" autocapitalize="none" autocomplete="username" required>
        </div>
        <div class="field">
          <label>Password</label>
          <input type="password" id="login-password" placeholder="••••••••" autocomplete="current-password" required>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Sign In</button>
      </form>
      <div class="auth-switch">
        Don't have an account?
        <button onclick="navigate('/register')">Create one</button>
      </div>
    </div>`;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.style.display = 'none';
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;
    try {
      const { token, user } = await API.post('/auth/login', { username, password });
      saveAuth(token, user);
      navigate('/');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}

function renderRegister() {
  app().innerHTML = `
    <div class="auth-screen">
      <div class="auth-logo">
        <span class="logo-icon">🫙</span>
        <h1>Create Account</h1>
        <p>Join Jars and start tracking</p>
      </div>
      <form class="auth-form" id="reg-form">
        <div id="reg-error" class="error-msg" style="display:none"></div>
        <div class="field">
          <label>Display Name</label>
          <input type="text" id="reg-name" placeholder="e.g. Ahmed" required>
        </div>
        <div class="field">
          <label>Username</label>
          <input type="text" id="reg-username" placeholder="e.g. ahmed123" autocapitalize="none" required>
        </div>
        <div class="field">
          <label>Password</label>
          <input type="password" id="reg-password" placeholder="At least 6 characters" autocomplete="new-password" required>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Create Account</button>
      </form>
      <div class="auth-switch">
        Already have an account?
        <button onclick="navigate('/login')">Sign in</button>
      </div>
    </div>`;

  document.getElementById('reg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('reg-error');
    errEl.style.display = 'none';
    const display_name = document.getElementById('reg-name').value;
    const username     = document.getElementById('reg-username').value;
    const password     = document.getElementById('reg-password').value;
    try {
      const { token, user } = await API.post('/auth/register', { display_name, username, password });
      saveAuth(token, user);
      navigate('/');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}

/* ── Home ──────────────────────────────────────────────────────────────── */
async function renderHome() {
  app().innerHTML = `
    <div class="page">
      <div class="page-header">
        <h1>🫙 Jars</h1>
        <button class="btn btn-ghost btn-sm" id="logout-btn">Sign out</button>
      </div>
      <div class="page-content">
        <div class="home-actions">
          <button class="btn btn-primary" id="new-wallet-btn">+ New Wallet</button>
          <button class="btn btn-ghost" id="join-wallet-btn" style="border:1.5px solid var(--border)">Join Wallet</button>
        </div>
        <div id="wallet-list-container"><div class="spinner"></div></div>
      </div>
    </div>`;

  document.getElementById('logout-btn').addEventListener('click', () => {
    clearAuth();
    navigate('/login');
  });
  document.getElementById('new-wallet-btn').addEventListener('click', () => openCreateWallet());
  document.getElementById('join-wallet-btn').addEventListener('click', () => openJoinWallet());

  try {
    state.wallets = await API.get('/wallets');
    renderWalletList();
  } catch (err) {
    document.getElementById('wallet-list-container').innerHTML = `<p style="color:var(--expense)">${err.message}</p>`;
  }
}

async function refreshWalletList() {
  state.wallets = await API.get('/wallets');
  renderWalletList();
}

function renderWalletList() {
  const container = document.getElementById('wallet-list-container');
  if (!container) return;
  if (!state.wallets.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🫙</div>
        <p>No wallets yet. Create one to get started!</p>
      </div>`;
    return;
  }
  container.innerHTML = `<div class="wallet-list">${state.wallets.map(walletCard).join('')}</div>`;
  container.querySelectorAll('.wallet-card').forEach(el => {
    el.addEventListener('click', () => navigate(`/wallet/${el.dataset.id}`));
  });
}

function walletCard(w) {
  return `
    <button class="wallet-card" data-id="${w.id}">
      <div class="wallet-icon ${w.type}">${w.type === 'shared' ? '👫' : '👤'}</div>
      <div class="wallet-info">
        <h3>${escHtml(w.name)}</h3>
        <div class="wallet-meta">${w.type === 'shared' ? 'Shared wallet' : 'Personal wallet'}</div>
      </div>
    </button>`;
}

/* ── Create & Join Wallet ──────────────────────────────────────────────── */
function openCreateWallet() {
  const modal = document.getElementById('create-wallet-modal');
  document.getElementById('wallet-name').value = '';
  document.getElementById('wallet-budget').value = '';
  document.getElementById('create-wallet-error').style.display = 'none';
  let wtype = 'personal';
  const setWType = (t) => {
    wtype = t;
    document.querySelectorAll('.wtype-btn').forEach(b => b.classList.toggle('active', b.dataset.wtype === t));
  };
  document.querySelectorAll('.wtype-btn').forEach(b => b.onclick = () => setWType(b.dataset.wtype));
  setWType('personal');
  modal.classList.add('open');

  document.getElementById('cancel-create-wallet').onclick = () => modal.classList.remove('open');
  modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };

  document.getElementById('create-wallet-form').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('create-wallet-error');
    errEl.style.display = 'none';
    const name         = document.getElementById('wallet-name').value;
    const total_budget = parseFloat(document.getElementById('wallet-budget').value) || null;
    try {
      await API.post('/wallets', { name, type: wtype, total_budget });
      modal.classList.remove('open');
      await refreshWalletList();
      showToast('Wallet created!');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  };
}

function openJoinWallet() {
  const modal = document.getElementById('join-wallet-modal');
  document.getElementById('join-code').value = '';
  document.getElementById('join-wallet-error').style.display = 'none';
  modal.classList.add('open');

  document.getElementById('cancel-join-wallet').onclick = () => modal.classList.remove('open');
  modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };

  document.getElementById('join-wallet-form').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('join-wallet-error');
    errEl.style.display = 'none';
    const invite_code = document.getElementById('join-code').value.trim().toUpperCase();
    try {
      const { wallet } = await API.post('/wallets/join', { invite_code });
      modal.classList.remove('open');
      await refreshWalletList();
      showToast(`Joined "${wallet.name}"!`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  };
}

/* ── Wallet Detail ─────────────────────────────────────────────────────── */
async function renderWalletDetail(id) {
  app().innerHTML = `<div class="page"><div class="spinner"></div></div>`;
  try {
    state.currentWallet  = await API.get(`/wallets/${id}`);
    state.currentEntries = await API.get(`/wallets/${id}/entries?year=${state.currentYear}&month=${state.currentMonth}`);
    state.entryWalletId  = id;
    if (!['overview','entries','budget'].includes(state.currentTab)) state.currentTab = 'overview';
    buildWalletDetailPage();
  } catch (err) {
    app().innerHTML = `<p style="padding:20px;color:var(--expense)">${err.message}</p>`;
  }
}

function buildWalletDetailPage() {
  const w = state.currentWallet;
  app().innerHTML = `
    <div class="page">
      <div class="page-header">
        <button class="back-btn" onclick="navigate('/')">‹ Back</button>
        <h1>${escHtml(w.name)}</h1>
        <button class="btn btn-ghost btn-sm" onclick="navigate('/wallet/${w.id}/settings')">⚙️</button>
      </div>
      <div class="page-content" id="tab-content"></div>
    </div>
    <div class="tab-bar">
      <button class="tab-btn ${state.currentTab==='overview'?'active':''}" onclick="switchTab('overview')">
        <span class="tab-icon">📊</span>Overview
      </button>
      <button class="tab-btn ${state.currentTab==='entries'?'active':''}" onclick="switchTab('entries')">
        <span class="tab-icon">📋</span>Entries
      </button>
      <button class="tab-btn ${state.currentTab==='budget'?'active':''}" onclick="switchTab('budget')">
        <span class="tab-icon">🎯</span>Budget
      </button>
    </div>`;

  if (state.currentTab === 'entries') {
    app().insertAdjacentHTML('beforeend', `
      <button class="fab" onclick="openEntrySheet()">＋</button>`);
  }

  renderTab();
  bindEntrySheet();
}

function switchTab(tab) {
  state.currentTab = tab;
  buildWalletDetailPage();
}

function renderTab() {
  const el = document.getElementById('tab-content');
  if (!el) return;
  if (state.currentTab === 'overview') renderOverviewTab(el);
  else if (state.currentTab === 'entries') renderEntriesTab(el);
  else if (state.currentTab === 'budget') renderBudgetTab(el);
}

/* ── Overview Tab ──────────────────────────────────────────────────────── */
function renderOverviewTab(el) {
  const entries = state.currentEntries;
  const totalIncome  = entries.filter(e => e.type === 'income').reduce((s,e) => s + e.amount, 0);
  const totalExpense = entries.filter(e => e.type === 'expense').reduce((s,e) => s + e.amount, 0);
  const net = totalIncome - totalExpense;

  // Category totals (expenses only)
  const catMap = {};
  entries.filter(e => e.type === 'expense').forEach(e => {
    catMap[e.category] = (catMap[e.category] || 0) + e.amount;
  });
  const cats = Object.entries(catMap).sort((a,b) => b[1]-a[1]);

  // Budget progress
  const w = state.currentWallet;
  const budgetMap = {};
  (w.category_budgets || []).forEach(cb => { budgetMap[cb.category] = cb.budget; });

  el.innerHTML = `
    <div class="month-nav">
      <button onclick="changeMonth(-1)">‹</button>
      <span class="month-label">${monthName(state.currentYear, state.currentMonth)}</span>
      <button onclick="changeMonth(1)">›</button>
    </div>
    <div class="summary-bar">
      <div>
        <div class="s-label">Income</div>
        <div class="s-value income-val">+${fmt(totalIncome)}</div>
      </div>
      <div>
        <div class="s-label">Balance</div>
        <div class="s-value">${net >= 0 ? '+' : ''}${fmt(net)}</div>
      </div>
      <div>
        <div class="s-label">Expenses</div>
        <div class="s-value expense-val">-${fmt(totalExpense)}</div>
      </div>
    </div>
    ${w.total_budget ? `
    <div class="card">
      <div class="card-body">
        <div class="card-title">Monthly Budget</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span style="font-weight:700;font-size:1.1rem">${fmt(totalExpense)} <span style="color:var(--muted);font-size:.85rem;font-weight:400">of ${fmt(w.total_budget)}</span></span>
          <span style="font-size:.85rem;color:var(--muted)">${Math.round((totalExpense/w.total_budget)*100)}%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill ${totalExpense > w.total_budget ? 'over' : ''}"
               style="width:${Math.min((totalExpense/w.total_budget)*100,100)}%;background:${totalExpense > w.total_budget ? 'var(--expense)' : 'var(--primary)'}"></div>
        </div>
      </div>
    </div>` : ''}
    <div class="card">
      <div class="card-body">
        <div class="card-title">Spending by Category</div>
        <div class="chart-container">
          <canvas id="cat-chart"></canvas>
          ${!cats.length ? '<div class="chart-empty">No expenses this month</div>' : ''}
        </div>
      </div>
    </div>
    ${cats.length ? `
    <div class="card">
      <div class="card-body">
        <div class="card-title">Category Breakdown</div>
        <div class="category-list">
          ${cats.map(([cat, amt]) => {
            const catBudget = budgetMap[cat];
            const pct = catBudget ? Math.min((amt / catBudget) * 100, 100) : null;
            const over = catBudget && amt > catBudget;
            return `
              <div class="category-row">
                <div class="category-row-top">
                  <div class="category-badge">
                    <div class="cat-dot" style="background:${catColor(cat)}"></div>
                    ${escHtml(cat)}
                  </div>
                  <span style="font-weight:700">${fmt(amt)}${catBudget ? ` <span style="color:var(--muted);font-weight:400;font-size:.8rem">/ ${fmt(catBudget)}</span>` : ''}</span>
                </div>
                ${pct !== null ? `
                <div class="progress-bar">
                  <div class="progress-fill ${over ? 'over' : ''}"
                       style="width:${pct}%;background:${over ? 'var(--expense)' : catColor(cat)}"></div>
                </div>` : ''}
              </div>`;
          }).join('')}
        </div>
      </div>
    </div>` : ''}`;

  // Render chart
  if (cats.length) {
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    const ctx = document.getElementById('cat-chart').getContext('2d');
    state.chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: cats.map(([c]) => c),
        datasets: [{
          data:            cats.map(([,v]) => v),
          backgroundColor: cats.map(([c]) => catColor(c)),
          borderWidth: 2,
          borderColor: '#fff',
        }],
      },
      options: {
        cutout: '65%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${fmt(ctx.parsed)}`
            }
          }
        },
        animation: { duration: 400 },
      },
    });
  }
}

async function changeMonth(delta) {
  let m = state.currentMonth + delta;
  let y = state.currentYear;
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1;  y++; }
  state.currentMonth = m;
  state.currentYear  = y;
  try {
    state.currentEntries = await API.get(`/wallets/${state.currentWallet.id}/entries?year=${y}&month=${m}`);
    renderTab();
  } catch {}
}

/* ── Entries Tab ───────────────────────────────────────────────────────── */
function renderEntriesTab(el) {
  const entries = state.currentEntries;

  el.innerHTML = `
    <div class="month-nav">
      <button onclick="changeMonth(-1)">‹</button>
      <span class="month-label">${monthName(state.currentYear, state.currentMonth)}</span>
      <button onclick="changeMonth(1)">›</button>
    </div>
    ${entries.length ? `
    <div class="entries-list">
      ${entries.map(entryItem).join('')}
    </div>` : `
    <div class="empty-state">
      <div class="empty-icon">📭</div>
      <p>No entries this month.<br>Tap + to add one.</p>
    </div>`}`;

  el.querySelectorAll('.entry-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteEntry(parseInt(btn.dataset.id)));
  });
}

function entryItem(e) {
  const isOwn = e.user_id === state.user.id;
  const icon = e.type === 'income' ? '📥' : '📤';
  const w = state.currentWallet;
  const showBy = w.type === 'shared';
  return `
    <div class="entry-item">
      <div class="entry-type-dot ${e.type}">${icon}</div>
      <div class="entry-info">
        <div class="entry-desc">${escHtml(e.description || e.category)}</div>
        <div class="entry-meta">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${catColor(e.category)};margin-right:4px"></span>
          ${escHtml(e.category)} · ${fmtDate(e.date)}${showBy ? ` · ${escHtml(e.added_by_name)}` : ''}
        </div>
      </div>
      <div class="entry-right">
        <div class="entry-amount ${e.type}">${e.type==='income'?'+':'-'}${fmt(e.amount)}</div>
        ${isOwn ? `<button class="entry-delete" data-id="${e.id}" title="Delete">✕</button>` : ''}
      </div>
    </div>`;
}

async function deleteEntry(id) {
  if (!confirm('Delete this entry?')) return;
  try {
    await API.delete(`/wallets/${state.currentWallet.id}/entries/${id}`);
    state.currentEntries = state.currentEntries.filter(e => e.id !== id);
    renderTab();
    showToast('Entry deleted');
  } catch (err) {
    showToast(err.message);
  }
}

/* ── Add Entry Sheet ───────────────────────────────────────────────────── */
function openEntrySheet() {
  // Reset form
  document.getElementById('entry-amount').value = '';
  document.getElementById('entry-desc').value = '';
  document.getElementById('entry-date').value = new Date().toISOString().slice(0, 10);
  setEntryType('expense');
  document.getElementById('entry-sheet').classList.add('open');
  setTimeout(() => document.getElementById('entry-amount').focus(), 300);
}

function setEntryType(type) {
  state.entryType = type;
  const expBtn = document.getElementById('btn-expense');
  const incBtn = document.getElementById('btn-income');
  expBtn.classList.toggle('active', type === 'expense');
  expBtn.classList.toggle('expense', type === 'expense');
  incBtn.classList.toggle('active', type === 'income');
  incBtn.classList.toggle('income', type === 'income');
  populateCategoryDropdown();
}

function populateCategoryDropdown() {
  const cats = state.entryType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const sel = document.getElementById('entry-category');
  if (sel) sel.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
}

function bindEntrySheet() {
  const sheet = document.getElementById('entry-sheet');
  document.getElementById('btn-expense').addEventListener('click', () => setEntryType('expense'));
  document.getElementById('btn-income').addEventListener('click',  () => setEntryType('income'));

  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.classList.remove('open');
  });

  document.getElementById('entry-form').onsubmit = async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('entry-submit');
    submitBtn.disabled = true;
    try {
      const entry = await API.post(`/wallets/${state.entryWalletId}/entries`, {
        type:        state.entryType,
        amount:      parseFloat(document.getElementById('entry-amount').value),
        category:    document.getElementById('entry-category').value,
        description: document.getElementById('entry-desc').value,
        date:        document.getElementById('entry-date').value,
      });
      sheet.classList.remove('open');
      // Add to current list if it matches current month filter
      const entryMonth = new Date(entry.date + 'T00:00:00').getMonth() + 1;
      const entryYear  = new Date(entry.date + 'T00:00:00').getFullYear();
      if (entryMonth === state.currentMonth && entryYear === state.currentYear) {
        state.currentEntries.unshift(entry);
      }
      renderTab();
      showToast('Entry added!');
    } catch (err) {
      showToast(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  };

  populateCategoryDropdown();
}

/* ── Budget Tab ────────────────────────────────────────────────────────── */
function renderBudgetTab(el) {
  const w = state.currentWallet;
  const budgetMap = {};
  (w.category_budgets || []).forEach(cb => { budgetMap[cb.category] = cb.budget; });

  el.innerHTML = `
    <div class="card">
      <div class="card-body">
        <form class="budget-form" id="budget-form">
          <div class="field">
            <label>Total Monthly Budget</label>
            <input type="number" id="bgt-total" placeholder="No limit" min="0" step="0.01" inputmode="decimal"
              value="${w.total_budget || ''}">
          </div>
          <div class="budget-divider">Per Category</div>
          ${EXPENSE_CATEGORIES.map(cat => `
            <div class="budget-cat-row">
              <div class="cat-label">
                <div class="cat-dot" style="background:${catColor(cat)}"></div>
                ${escHtml(cat)}
              </div>
              <input type="number" class="bgt-cat" data-cat="${cat}"
                placeholder="No limit" min="0" step="0.01" inputmode="decimal"
                value="${budgetMap[cat] || ''}">
            </div>`).join('')}
          <button type="submit" class="btn btn-primary btn-full">Save Budgets</button>
        </form>
      </div>
    </div>`;

  document.getElementById('budget-form').onsubmit = async (e) => {
    e.preventDefault();
    const total_budget = parseFloat(document.getElementById('bgt-total').value) || null;
    const category_budgets = Array.from(document.querySelectorAll('.bgt-cat')).map(inp => ({
      category: inp.dataset.cat,
      budget:   parseFloat(inp.value) || 0,
    }));
    try {
      const updated = await API.put(`/wallets/${state.currentWallet.id}/budgets`, { total_budget, category_budgets });
      state.currentWallet = { ...state.currentWallet, ...updated };
      showToast('Budgets saved!');
    } catch (err) {
      showToast(err.message);
    }
  };
}

/* ── Settings ──────────────────────────────────────────────────────────── */
async function renderWalletSettings(id) {
  app().innerHTML = `<div class="page"><div class="spinner"></div></div>`;
  try {
    const w = await API.get(`/wallets/${id}`);
    state.currentWallet = w;
    const isOwner = w.owner_id === state.user.id;

    app().innerHTML = `
      <div class="page">
        <div class="page-header">
          <button class="back-btn" onclick="navigate('/wallet/${id}')">‹ Back</button>
          <h1>Settings</h1>
          <span></span>
        </div>
        <div class="page-content settings-section">
          ${isOwner ? `
          <div class="card">
            <div class="card-body">
              <div class="card-title">Wallet Name</div>
              <form id="rename-form" style="display:flex;gap:10px">
                <input type="text" id="new-name" value="${escHtml(w.name)}" style="flex:1">
                <button type="submit" class="btn btn-primary btn-sm">Save</button>
              </form>
            </div>
          </div>` : ''}
          ${w.type === 'shared' ? `
          <div class="card">
            <div class="card-body">
              <div class="card-title">Invite Code</div>
              <div class="code-display">
                <div class="code-value" id="invite-code">••••••</div>
                <div class="code-hint">Share this code so others can join</div>
              </div>
              <button class="btn btn-ghost btn-full" id="show-code-btn" style="margin-top:10px">Show / Copy Code</button>
            </div>
          </div>
          <div class="card">
            <div class="card-body">
              <div class="card-title">Members (${w.members.length})</div>
              ${w.members.map(m => `
                <div class="member-item">
                  <div class="member-avatar">${initials(m.display_name)}</div>
                  <div class="member-info">
                    <h3>${escHtml(m.display_name)}</h3>
                    <p>@${escHtml(m.username)}${m.id === w.owner_id ? ' · Owner' : ''}</p>
                  </div>
                </div>`).join('')}
            </div>
          </div>` : ''}
          <div class="danger-zone">
            <h3>Danger Zone</h3>
            ${isOwner
              ? `<button class="btn btn-danger btn-full" id="delete-wallet-btn">Delete Wallet</button>`
              : `<button class="btn btn-danger btn-full" id="leave-wallet-btn">Leave Wallet</button>`}
          </div>
        </div>
      </div>`;

    if (isOwner) {
      document.getElementById('rename-form').onsubmit = async (e) => {
        e.preventDefault();
        const name = document.getElementById('new-name').value;
        try {
          await API.patch(`/wallets/${id}`, { name });
          showToast('Renamed!');
        } catch (err) { showToast(err.message); }
      };
      document.getElementById('delete-wallet-btn').onclick = async () => {
        if (!confirm(`Delete "${w.name}"? This cannot be undone.`)) return;
        try {
          await API.delete(`/wallets/${id}`);
          navigate('/');
          showToast('Wallet deleted');
        } catch (err) { showToast(err.message); }
      };
    } else {
      document.getElementById('leave-wallet-btn').onclick = async () => {
        if (!confirm(`Leave "${w.name}"?`)) return;
        try {
          await API.delete(`/wallets/${id}`);
          navigate('/');
          showToast('Left wallet');
        } catch (err) { showToast(err.message); }
      };
    }

    if (w.type === 'shared') {
      document.getElementById('show-code-btn').onclick = async () => {
        try {
          const { invite_code } = await API.get(`/wallets/${id}/code`);
          document.getElementById('invite-code').textContent = invite_code;
          if (navigator.clipboard) {
            await navigator.clipboard.writeText(invite_code);
            showToast('Code copied to clipboard!');
          }
        } catch (err) { showToast(err.message); }
      };
    }
  } catch (err) {
    app().innerHTML = `<p style="padding:20px;color:var(--expense)">${err.message}</p>`;
  }
}

/* ── Utility ───────────────────────────────────────────────────────────── */
function escHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

/* ── Boot ──────────────────────────────────────────────────────────────── */
loadAuth();
router();
