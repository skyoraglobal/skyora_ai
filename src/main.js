import { createClient } from '@supabase/supabase-js';
import './style.css';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!SUPABASE_URL || !SUPABASE_KEY) {
  app.innerHTML = '<main class="shell"><section class="panel"><h1>Skyora setup required</h1><p>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Cloudflare Pages.</p></section></main>';
} else {
  const db = createClient(SUPABASE_URL, SUPABASE_KEY);

  // ---- Roles -------------------------------------------------------------
  // profiles.role is one of: ceo / accounts / sales.
  // Legacy roles are mapped in the UI (least privilege where unclear):
  //   admin -> ceo, finance -> accounts,
  //   employee / operations / hr (and anything unknown) -> sales.
  // Real enforcement is server-side (RLS / views / RPCs); this mapping only
  // decides what the UI shows.
  function normalizeRole(raw) {
    const r = String(raw || '').trim().toLowerCase();
    if (r === 'ceo' || r === 'admin') return 'ceo';
    if (r === 'accounts' || r === 'finance') return 'accounts';
    return 'sales'; // sales, employee, operations, hr, unknown, missing
  }
  const ROLE_LABELS = { ceo: 'CEO', accounts: 'Accounts', sales: 'Sales' };

  const SERVICE_TYPES = [
    ['ticket_local', 'Ticket — Local'],
    ['ticket_international', 'Ticket — International'],
    ['umrah', 'Umrah Package'],
    ['tour_local', 'Tour — Local'],
    ['tour_international', 'Tour — International'],
    ['visa', 'Visa Assistance'],
    ['corporate', 'Corporate Travel']
  ];
  const serviceLabel = t =>
    (SERVICE_TYPES.find(([v]) => v === t) || [null, t || '—'])[1];

  const BOOKING_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

  // No generic skyora_records modules anywhere: bookings workspace covers
  // every service type via the service_type filter.
  const modules = [
    { id: 'bookings', name: 'Bookings', icon: '✈️', roles: ['ceo', 'accounts', 'sales'],
      desc: 'Tickets, Umrah, tours, visa and corporate bookings in one workspace' },
    { id: 'payments', name: 'Payments & Expenses', icon: '🧾', roles: ['ceo', 'accounts'],
      desc: 'Customer receipts, supplier payments and daily expenses' },
    { id: 'finance', name: 'Finance & Accounting', icon: '💰', roles: ['ceo', 'accounts'],
      desc: 'Chart of accounts, journals and financial reports' },
    { id: 'reports', name: 'Monthly Service Report', icon: '📊', roles: ['ceo', 'accounts', 'sales'],
      desc: 'Month-wise sales by service: tickets, Umrah, tours, visa, corporate' },
    { id: 'customers', name: 'Customers & Suppliers', icon: '👥', roles: ['ceo', 'accounts', 'sales'],
      desc: 'Customer and supplier master records' },
    { id: 'banks', name: 'Bank', icon: '🏦', roles: ['ceo', 'accounts'],
      desc: 'Manage company bank accounts' },
    { id: 'cash', name: 'Cash', icon: '💵', roles: ['ceo', 'accounts'],
      desc: 'Manage branch cash accounts' },
    { id: 'employees', name: 'Employees & Payroll', icon: '🧑‍💼', roles: ['ceo', 'accounts'],
      desc: 'Employee records, monthly payroll and payslips' },
    { id: 'inventory', name: 'Inventory', icon: '📦', roles: ['ceo'], placeholder: true,
      desc: 'Items, stock and purchase records (coming soon)' },
    { id: 'whatsapp', name: 'WhatsApp Service', icon: '💬', roles: ['ceo'], placeholder: true,
      desc: 'Customer messaging integration (API connection required)' },
    { id: 'assistant', name: 'AI Business Assistant', icon: '🤖', roles: ['ceo'], placeholder: true,
      desc: 'AI integration (API connection required)' }
  ];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const fmtPKR = v => 'PKR ' + Number(v || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });

  let currentUser = null;
  let currentRole = 'sales'; // least privilege until profile is loaded
  let profileName = '';
  let profileNotice = '';
  let activeModule = null;

  // Caches for invoice / payslip lookups (ids only in data attributes).
  let bookingCache = [];
  let partyList = [];
  let partyMap = new Map();
  let payrollItemCache = [];
  let payrollDraft = [];

  const today = () => new Date().toISOString().slice(0, 10);
  const thisMonth = () => today().slice(0, 7);
  const isCeo = () => currentRole === 'ceo';
  const isSales = () => currentRole === 'sales';
  const visibleModules = () => modules.filter(m => m.roles.includes(currentRole));
  const moduleName = m =>
    (m.id === 'bookings' && isSales()) ? 'My Bookings' : m.name;

  // Friendly fallback when the Phase 1 SQL has not been run yet.
  const SQL_MISSING = 'Phase 1 SQL abhi run nahi hua — ye feature database update ke baad chalega.';
  const looksLikeMissingSql = err =>
    /does not exist|schema cache|function|relation|not found|PGRST/i
      .test(String(err?.message || err || ''));

  function setStatus(message, bad = false) {
    const el = document.querySelector('#status');
    if (el) {
      el.textContent = message;
      el.className = bad ? 'error' : 'success';
    }
  }

  // ---- Auth --------------------------------------------------------------
  // Public sign-up is removed: accounts are created by the CEO only
  // (Supabase Auth public sign-up must also stay disabled server-side).
  function login(message = '') {
    app.innerHTML = `
      <main class="auth-wrap">
        <section class="panel auth">
          <div class="brand-mark">S</div>
          <h1>SKYORA GLOBAL</h1>
          <p class="muted">Travel &amp; Tourism • Business Management</p>
          <h2>Sign in</h2>
          <label>Email address</label>
          <input id="email" type="email" autocomplete="username" placeholder="you@example.com">
          <label>Password</label>
          <input id="password" type="password" autocomplete="current-password" placeholder="Password">
          <button id="signin" class="primary full">Sign in</button>
          <p class="muted">Accounts are created by CEO only.</p>
          <p id="auth-status">${esc(message)}</p>
        </section>
      </main>`;

    document.querySelector('#signin').onclick = async () => {
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) document.querySelector('#auth-status').textContent = error.message;
    };
  }

  async function loadProfile() {
    profileName = '';
    profileNotice = '';
    try {
      const { data, error } = await db
        .from('profiles')
        .select('full_name, role')
        .eq('id', currentUser.id)
        .maybeSingle();
      if (error || !data) {
        currentRole = 'sales';
        profileNotice = 'Aapka profile/role nahi mila — least-privilege Sales access diya gaya hai. CEO se profile set karwayen.';
        return;
      }
      profileName = data.full_name || '';
      currentRole = normalizeRole(data.role);
    } catch (_e) {
      currentRole = 'sales';
      profileNotice = 'Profile load nahi hua — least-privilege Sales access diya gaya hai. CEO se rabta karein.';
    }
  }

  // Guard against double-render: onAuthStateChange and getSession both fire.
  let renderedUserId = null;
  let loginRendered = false;

  async function handleAuth(session) {
    if (session?.user) {
      if (renderedUserId === session.user.id) return; // already rendered
      renderedUserId = session.user.id;
      loginRendered = false;
      currentUser = session.user;
      await loadProfile();
      if (renderedUserId !== session.user.id) return; // user changed meanwhile
      renderShell();
    } else {
      if (loginRendered && !currentUser) return;
      renderedUserId = null;
      currentUser = null;
      currentRole = 'sales';
      profileName = '';
      profileNotice = '';
      loginRendered = true;
      login();
    }
  }

  function renderShell() {
    const mods = visibleModules();
    app.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="brand">
            <span class="brand-mark small">S</span>
            <div><b>SKYORA</b><small>GLOBAL ERP</small></div>
          </div>
          <nav id="nav"></nav>
          <div class="side-foot">
            <small>Islamabad, Pakistan</small>
            <small>Base currency: PKR</small>
          </div>
        </aside>
        <main class="main-area">
          <header class="topbar">
            <div>
              <span class="eyebrow">BUSINESS MANAGEMENT</span>
              <h1 id="page-title">Overview</h1>
            </div>
            <div class="user-area">
              <span id="user-email"></span>
              <span class="role-badge">${esc(ROLE_LABELS[currentRole] || currentRole)}</span>
              <button id="logout" class="secondary">Sign out</button>
            </div>
          </header>
          ${profileNotice ? `<div class="notice error">${esc(profileNotice)}</div>` : ''}
          <div id="content"></div>
          <p id="status" role="status"></p>
        </main>
      </div>`;

    document.querySelector('#user-email').textContent =
      profileName ? `${profileName} (${currentUser.email || ''})` : (currentUser.email || '');
    document.querySelector('#logout').onclick = async () => {
      await db.auth.signOut();
    };

    document.querySelector('#nav').innerHTML =
      `<button class="nav-item selected" data-id="home">⌂ <span>Overview</span></button>` +
      mods.map(m =>
        `<button class="nav-item" data-id="${m.id}">${m.icon} <span>${esc(moduleName(m))}</span></button>`
      ).join('');

    document.querySelectorAll('.nav-item').forEach(b => {
      b.onclick = () => openModule(b.dataset.id);
    });

    dashboard();
  }

  // ---- Dashboard ---------------------------------------------------------
  function dashboard() {
    activeModule = 'home';
    const title = isCeo() ? 'CEO Dashboard'
      : isSales() ? 'My Dashboard' : 'Accounts Overview';
    document.querySelector('#page-title').textContent = title;

    document.querySelectorAll('.nav-item').forEach(b =>
      b.classList.toggle('selected', b.dataset.id === 'home')
    );

    const mods = visibleModules();
    document.querySelector('#content').innerHTML = `
      <section class="welcome panel">
        <div>
          <span class="eyebrow">WELCOME BACK</span>
          <h2>Skyora Global Travel &amp; Tourism</h2>
          <p>${isSales()
            ? 'Aapki apni bookings aur selling summary yahan nazar aayegi.'
            : 'One workspace for travel operations, customers, finance and team management.'}</p>
        </div>
        <div class="welcome-meta"><b>PKR</b><span>Pakistan</span></div>
      </section>
      <div id="kpi-area"><p class="muted">Loading summary…</p></div>
      <div class="section-heading">
        <div><h2>Business modules</h2><p class="muted">Choose a module to open its workspace.</p></div>
      </div>
      <section class="module-grid">
        ${mods.map(m => `
          <button class="module-card" data-card="${m.id}">
            <span class="module-icon">${m.icon}</span>
            <b>${esc(moduleName(m))}</b>
            <small>${esc(m.desc)}</small>
            <span class="open-label">Open workspace →</span>
          </button>
        `).join('')}
      </section>`;

    document.querySelectorAll('[data-card]').forEach(b => {
      b.onclick = () => openModule(b.dataset.card);
    });

    loadDashboardKpis();
  }

  function kpiCards(cards) {
    return `<section class="kpi-grid">${cards.map(([label, value]) => `
      <div class="kpi-card"><small>${esc(label)}</small><b>${esc(value)}</b></div>
    `).join('')}</section>`;
  }

  async function loadDashboardKpis() {
    const area = document.querySelector('#kpi-area');
    if (!area) return;
    const stillHere = () => activeModule === 'home' && document.querySelector('#kpi-area') === area;

    if (isSales()) {
      // Sales summary comes only from the sales-safe view (own bookings,
      // selling price only — no supplier cost / margin columns exist there).
      const { data, error } = await db
        .from('skyora_bookings_sales')
        .select('selling_price, created_at')
        .limit(1000);
      if (!stillHere()) return;
      if (error) {
        area.innerHTML = `<div class="notice">${esc(SQL_MISSING)}</div>`;
        return;
      }
      const rows = data || [];
      const monthTotal = rows
        .filter(r => String(r.created_at || '').startsWith(thisMonth()))
        .reduce((s, r) => s + Number(r.selling_price || 0), 0);
      area.innerHTML = kpiCards([
        ['My bookings', String(rows.length)],
        ['This month selling', fmtPKR(monthTotal)]
      ]);
      return;
    }

    const { data, error } = await db.rpc('skyora_dashboard_kpis');
    if (!stillHere()) return;
    if (error || !data) {
      area.innerHTML = `<div class="notice">${esc(SQL_MISSING)}</div>`;
      return;
    }
    const row = Array.isArray(data) ? (data[0] || {}) : data;
    const cards = [
      ['Cash balance', fmtPKR(row.cash_balance)],
      ['Bank balance', fmtPKR(row.bank_balance)],
      ['Receivables (lena)', fmtPKR(row.receivables)],
      ['Payables (dena)', fmtPKR(row.payables)],
      ['This month sales', fmtPKR(row.month_sales)]
    ];
    // Margin card is CEO only, even if the RPC returned a value.
    if (isCeo()) cards.push(['This month margin', fmtPKR(row.month_margin)]);
    area.innerHTML = kpiCards(cards);
  }

  function openModule(id) {
    if (id === 'home') return dashboard();

    const m = modules.find(x => x.id === id);
    if (!m) return;

    if (!m.roles.includes(currentRole)) {
      activeModule = id;
      document.querySelector('#page-title').textContent = moduleName(m);
      document.querySelector('#content').innerHTML =
        `<section class="panel workspace"><div class="notice error">Is module ki access aapke role (${esc(ROLE_LABELS[currentRole] || currentRole)}) ko nahi hai.</div></section>`;
      return;
    }

    activeModule = id;
    document.querySelector('#page-title').textContent = moduleName(m);

    document.querySelectorAll('.nav-item').forEach(b =>
      b.classList.toggle('selected', b.dataset.id === id)
    );

    if (id === 'bookings') return bookingsWorkspace();
    if (id === 'payments') return paymentsWorkspace();
    if (id === 'finance') return financeWorkspace();
    if (id === 'reports') return reportsWorkspace();
    if (id === 'customers') return partiesWorkspace();
    if (id === 'banks' || id === 'cash') return financialAccountsWorkspace(id);
    if (id === 'employees') return employeesWorkspace();

    // CEO-only placeholders (inventory / WhatsApp / AI assistant).
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="module-icon">${m.icon}</div>
        <h2>${esc(m.name)}</h2>
        <p>${esc(m.desc)}.</p>
        <div class="notice">
          <b>Coming soon / integration required</b>
          <p>This workspace is reserved and is not active yet. It will be enabled in a later phase.</p>
        </div>
      </section>`;
  }

  // ---- Shared lookups ----------------------------------------------------
  async function fetchParties() {
    const { data, error } = await db
      .from('skyora_parties')
      .select('id, display_name, is_customer, is_supplier, is_active')
      .order('display_name')
      .limit(500);
    partyList = error ? [] : (data || []);
    partyMap = new Map(partyList.map(p => [p.id, p.display_name]));
    return { list: partyList, error };
  }

  const partyOptions = (filterFn, placeholder) =>
    `<option value="">${esc(placeholder)}</option>` +
    partyList.filter(filterFn).map(p =>
      `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`
    ).join('');

  // ---- Finance & Accounting (CEO / accounts) — Phase 2 -------------------
  // Journal entries auto-post hoti hain (booking/payment/expense/payroll
  // triggers). Yahan: journal, manual entry, ledger, trial balance, P&L,
  // balance sheet, customer/supplier ledger. Sales ko ye module milta hi nahi.
  let coaCache = [];

  async function fetchCoa() {
    const { data, error } = await db
      .from('skyora_chart_of_accounts')
      .select('*').eq('is_active', true).order('account_code');
    coaCache = error ? [] : (data || []);
    return { list: coaCache, error };
  }

  const finError = (area, error) => {
    area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
      ? 'Phase 2 SQL abhi run nahi hua — journal/reports database update ke baad chalenge.'
      : esc(error.message)}</div>`;
  };

  function financeWorkspace() {
    const tabs = [
      ['journal', 'Journal Entries'],
      ['manual', 'Manual Entry'],
      ['ledger', 'General Ledger'],
      ['trial', 'Trial Balance'],
      ['pl', 'Profit & Loss'],
      ['bs', 'Balance Sheet'],
      ['customer', 'Customer Ledger'],
      ['supplier', 'Supplier Ledger'],
      ['coa', 'Chart of Accounts']
    ];
    if (isCeo()) tabs.push(['ceoprofit', 'CEO Profit']);

    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">FINANCE</span>
            <h2>Finance &amp; Accounting</h2>
            <p class="muted">Journal entries booking, payment, expense aur payroll se khud banti hain.</p>
          </div>
          <span class="currency-tag">PKR</span>
        </div>
        <div class="report-grid">
          ${tabs.map(([id, label]) =>
            `<button class="report-button" data-fin="${id}">${esc(label)} <span>→</span></button>`
          ).join('')}
        </div>
        <div id="module-data"><p class="muted">Loading journal…</p></div>
      </section>`;

    const open = id => {
      if (id === 'journal') return loadJournal();
      if (id === 'manual') return manualJournalForm();
      if (id === 'ledger') return generalLedgerView();
      if (id === 'trial') return trialBalanceView();
      if (id === 'pl') return profitLossView();
      if (id === 'bs') return balanceSheetView();
      if (id === 'customer') return partyLedgerView(true);
      if (id === 'supplier') return partyLedgerView(false);
      if (id === 'coa') return coaView();
      if (id === 'ceoprofit') return ceoProfitView();
    };
    document.querySelectorAll('[data-fin]').forEach(b => {
      b.onclick = () => open(b.dataset.fin);
    });
    loadJournal();
  }

  async function loadJournal() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading journal…</p>';
    const [entriesRes, linesRes] = await Promise.all([
      db.from('skyora_journal_entries').select('*')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false }).limit(200),
      db.from('skyora_journal_lines').select('*').limit(1000)
    ]);
    if (entriesRes.error) return finError(area, entriesRes.error);
    const entries = entriesRes.data || [];
    const linesByEntry = new Map();
    (linesRes.data || []).forEach(l => {
      if (!linesByEntry.has(l.entry_id)) linesByEntry.set(l.entry_id, []);
      linesByEntry.get(l.entry_id).push(l);
    });
    if (!entries.length) {
      area.innerHTML = `<div class="empty-state"><h3>Journal Entries</h3>
        Abhi koi entry nahi. Booking, payment ya expense daalte hi entry khud ban jayegi.</div>`;
      return;
    }
    area.innerHTML = `<h3>Journal Entries (${entries.length})</h3>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Reference</th><th>Description</th>
        <th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
        <tbody>${entries.map(e => {
          const lines = linesByEntry.get(e.id) || [];
          return lines.map((l, i) => `<tr>
            <td>${i === 0 ? esc(e.entry_date) : ''}</td>
            <td>${i === 0 ? esc(e.reference || '—') : ''}</td>
            <td>${i === 0 ? esc(e.description || '') : ''}</td>
            <td>${esc(l.account_code)} — ${esc(l.account_name || '')}</td>
            <td>${Number(l.debit) ? esc(fmtPKR(l.debit)) : '—'}</td>
            <td>${Number(l.credit) ? esc(fmtPKR(l.credit)) : '—'}</td>
          </tr>`).join('');
        }).join('')}</tbody>
      </table></div>`;
  }

  async function manualJournalForm() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    const { error } = await fetchCoa();
    if (error) return finError(area, error);
    const accountOptions = coaCache.map(a =>
      `<option value="${esc(a.account_code)}">${esc(a.account_code)} — ${esc(a.account_name)}</option>`).join('');
    const lineRow = () => `<div class="form-grid journal-line">
        <label>Account<select name="account_code">${accountOptions}</select></label>
        <label>Debit<input name="debit" type="number" min="0" step="0.01" value="0"></label>
        <label>Credit<input name="credit" type="number" min="0" step="0.01" value="0"></label>
      </div>`;
    area.innerHTML = `<h3>Manual Journal Entry</h3>
      <form id="manual-journal" class="record-form">
        <div class="form-grid">
          <label>Date<input name="entry_date" type="date" value="${today()}" required></label>
          <label>Reference<input name="reference" placeholder="JV-001"></label>
          <label>Description<input name="description" placeholder="Entry ki tafseel"></label>
        </div>
        <div id="journal-lines">${lineRow()}${lineRow()}</div>
        <p class="muted" id="journal-totals"></p>
        <button type="button" class="secondary" id="add-line">+ Add line</button>
        <button type="submit" class="primary">Post entry</button>
      </form>`;
    const totals = () => {
      let d = 0, c = 0;
      area.querySelectorAll('.journal-line').forEach(row => {
        d += Number(row.querySelector('[name=debit]').value || 0);
        c += Number(row.querySelector('[name=credit]').value || 0);
      });
      area.querySelector('#journal-totals').textContent =
        `Total debit ${fmtPKR(d)} · Total credit ${fmtPKR(c)}` +
        (d === c && d > 0 ? ' · Balanced ✓' : ' · Debit = credit lazmi hai');
      return { d, c };
    };
    area.querySelector('#journal-lines').addEventListener('input', totals);
    totals();
    area.querySelector('#add-line').onclick = () => {
      area.querySelector('#journal-lines')
        .insertAdjacentHTML('beforeend', lineRow());
      totals();
    };
    area.querySelector('#manual-journal').onsubmit = async ev => {
      ev.preventDefault();
      const { d, c } = totals();
      if (d <= 0 || d !== c) {
        setStatus('Debit aur credit barabar hona chahiye.', true);
        return;
      }
      const f = new FormData(ev.target);
      const lines = [...area.querySelectorAll('.journal-line')].map(row => ({
        account_code: row.querySelector('[name=account_code]').value,
        debit: Number(row.querySelector('[name=debit]').value || 0),
        credit: Number(row.querySelector('[name=credit]').value || 0)
      })).filter(l => l.debit > 0 || l.credit > 0);
      const { error: rpcError } = await db.rpc('create_manual_journal', {
        p_entry_date: f.get('entry_date'),
        p_reference: String(f.get('reference') || '').trim() || null,
        p_description: String(f.get('description') || '').trim() || null,
        p_lines: lines
      });
      if (rpcError) { setStatus(rpcError.message, true); return; }
      setStatus('Journal entry post ho gayi.');
      loadJournal();
    };
  }

  async function generalLedgerView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    const { error } = await fetchCoa();
    if (error) return finError(area, error);
    area.innerHTML = `<h3>General Ledger</h3>
      <div class="form-grid"><label>Account
        <select id="gl-account">${coaCache.map(a =>
          `<option value="${esc(a.account_code)}">${esc(a.account_code)} — ${esc(a.account_name)}</option>`).join('')}
        </select></label></div>
      <div id="gl-body"><p class="muted">Loading…</p></div>`;
    const load = async () => {
      const code = area.querySelector('#gl-account').value;
      const body = area.querySelector('#gl-body');
      const { data, error: qError } = await db
        .from('skyora_general_ledger').select('*')
        .eq('account_code', code)
        .order('entry_date').limit(1000);
      if (qError) return finError(body, qError);
      let running = 0;
      const rows = (data || []).map(r => {
        running += Number(r.debit || 0) - Number(r.credit || 0);
        return { ...r, running };
      });
      body.innerHTML = rows.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th>Party</th>
        <th>Debit</th><th>Credit</th><th>Balance</th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(r.entry_date)}</td><td>${esc(r.reference || '—')}</td>
          <td>${esc(r.description || '')}</td><td>${esc(r.party_name || '—')}</td>
          <td>${Number(r.debit) ? esc(fmtPKR(r.debit)) : '—'}</td>
          <td>${Number(r.credit) ? esc(fmtPKR(r.credit)) : '—'}</td>
          <td>${esc(fmtPKR(r.running))}</td></tr>`).join('')}
        </tbody></table></div>`
        : '<div class="empty-state">Is account mein abhi koi entry nahi.</div>';
    };
    area.querySelector('#gl-account').onchange = load;
    load();
  }

  async function trialBalanceView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading trial balance…</p>';
    const { data, error } = await db.from('skyora_trial_balance')
      .select('*').order('account_code');
    if (error) return finError(area, error);
    const rows = data || [];
    const td = rows.reduce((s, r) => s + Number(r.total_debit || 0), 0);
    const tc = rows.reduce((s, r) => s + Number(r.total_credit || 0), 0);
    area.innerHTML = `<h3>Trial Balance</h3>
      <div class="table-wrap"><table>
      <thead><tr><th>Code</th><th>Account</th><th>Type</th>
      <th>Total Debit</th><th>Total Credit</th><th>Balance</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td>${esc(r.account_code)}</td><td>${esc(r.account_name)}</td>
        <td>${esc(r.account_type)}</td>
        <td>${esc(fmtPKR(r.total_debit))}</td><td>${esc(fmtPKR(r.total_credit))}</td>
        <td>${esc(fmtPKR(r.balance))}</td></tr>`).join('')}
      <tr><td colspan="3"><b>TOTAL</b></td>
        <td><b>${esc(fmtPKR(td))}</b></td><td><b>${esc(fmtPKR(tc))}</b></td>
        <td><b>${td === tc ? 'Balanced ✓' : esc(fmtPKR(td - tc))}</b></td></tr>
      </tbody></table></div>`;
  }

  async function profitLossView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = `<h3>Profit &amp; Loss</h3>
      <div class="form-grid"><label>Month
        <input id="pl-month" type="month" value="${thisMonth()}"></label></div>
      <div id="pl-body"><p class="muted">Loading…</p></div>`;
    const load = async () => {
      const body = area.querySelector('#pl-body');
      const month = area.querySelector('#pl-month').value || thisMonth();
      const { data, error } = await db.rpc('skyora_profit_loss',
        { p_month: `${month}-01` });
      if (error) return finError(body, error);
      const rows = data || [];
      const rev = rows.filter(r => r.account_type === 'revenue')
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      const exp = rows.filter(r => r.account_type === 'expense')
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      body.innerHTML = `<div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Account</th><th>Type</th><th>Amount</th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(r.account_code)}</td><td>${esc(r.account_name)}</td>
          <td>${esc(r.account_type)}</td><td>${esc(fmtPKR(r.amount))}</td></tr>`).join('')}
        <tr><td colspan="3"><b>Total Revenue</b></td><td><b>${esc(fmtPKR(rev))}</b></td></tr>
        <tr><td colspan="3"><b>Total Expenses</b></td><td><b>${esc(fmtPKR(exp))}</b></td></tr>
        <tr><td colspan="3"><b>Net Profit / (Loss)</b></td>
          <td><b>${esc(fmtPKR(rev - exp))}</b></td></tr>
        </tbody></table></div>`;
    };
    area.querySelector('#pl-month').onchange = load;
    load();
  }

  async function balanceSheetView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading balance sheet…</p>';
    const { data, error } = await db.rpc('skyora_balance_sheet');
    if (error) return finError(area, error);
    const rows = data || [];
    const total = section => rows.filter(r => r.section === section)
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    area.innerHTML = `<h3>Balance Sheet</h3>
      <div class="table-wrap"><table>
      <thead><tr><th>Section</th><th>Code</th><th>Account</th><th>Amount</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td>${esc(r.section)}</td><td>${esc(r.account_code)}</td>
        <td>${esc(r.account_name)}</td><td>${esc(fmtPKR(r.amount))}</td></tr>`).join('')}
      <tr><td colspan="3"><b>Total Assets</b></td>
        <td><b>${esc(fmtPKR(total('Assets')))}</b></td></tr>
      <tr><td colspan="3"><b>Total Liabilities + Equity</b></td>
        <td><b>${esc(fmtPKR(total('Liabilities') + total('Equity')))}</b></td></tr>
      </tbody></table></div>`;
  }

  async function partyLedgerView(isCustomer) {
    const area = document.querySelector('#module-data');
    if (!area) return;
    await fetchParties();
    const parties = partyList.filter(p =>
      isCustomer ? p.is_customer : p.is_supplier);
    area.innerHTML = `<h3>${isCustomer ? 'Customer' : 'Supplier'} Ledger</h3>
      <div class="form-grid"><label>${isCustomer ? 'Customer' : 'Supplier'}
        <select id="party-select">
          <option value="">— Select —</option>
          ${parties.map(p =>
            `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}
        </select></label></div>
      <div id="party-ledger-body">
        <p class="muted">${parties.length
          ? 'Party select karein.' : 'Abhi koi party nahi hai.'}</p></div>`;
    area.querySelector('#party-select').onchange = async ev => {
      const body = area.querySelector('#party-ledger-body');
      if (!ev.target.value) { body.innerHTML = ''; return; }
      body.innerHTML = '<p class="muted">Loading…</p>';
      const { data, error } = await db.from('skyora_party_ledger')
        .select('*').eq('party_id', Number(ev.target.value))
        .eq('account_code', isCustomer ? '1100' : '2000')
        .order('entry_date').limit(1000);
      if (error) return finError(body, error);
      let running = 0;
      const rows = (data || []).map(r => {
        running += isCustomer
          ? Number(r.debit || 0) - Number(r.credit || 0)
          : Number(r.credit || 0) - Number(r.debit || 0);
        return { ...r, running };
      });
      body.innerHTML = rows.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Reference</th><th>Description</th>
        <th>Debit</th><th>Credit</th><th>${isCustomer ? 'Lena (Balance)' : 'Dena (Balance)'}</th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(r.entry_date)}</td><td>${esc(r.reference || '—')}</td>
          <td>${esc(r.description || '')}</td>
          <td>${Number(r.debit) ? esc(fmtPKR(r.debit)) : '—'}</td>
          <td>${Number(r.credit) ? esc(fmtPKR(r.credit)) : '—'}</td>
          <td>${esc(fmtPKR(r.running))}</td></tr>`).join('')}
        </tbody></table></div>`
        : '<div class="empty-state">Is party ki abhi koi entry nahi.</div>';
    };
  }

  async function coaView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    const { list, error } = await fetchCoa();
    if (error) return finError(area, error);
    renderTable(area, 'Chart of Accounts', list);
  }

  async function ceoProfitView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading…</p>';
    const { data, error } = await db.from('skyora_ceo_profit').select('*');
    if (error) return finError(area, error);
    renderTable(area, 'CEO Profit', data || []);
  }


  // ---- Customers & Suppliers ---------------------------------------------
  function partiesWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">MASTER DATA</span>
            <h2>Customers &amp; Suppliers</h2>
            <p class="muted">A party can be a customer, supplier, or both.</p>
          </div>
          <button class="primary" id="add-party">+ Add party</button>
        </div>
        <div id="party-form"></div>
        <div id="party-list"><p class="muted">Loading parties…</p></div>
      </section>`;

    document.querySelector('#add-party').onclick = () => partyForm();
    loadParties();
  }

  async function loadParties() {
    const area = document.querySelector('#party-list');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_parties')
      .select('*')
      .order('display_name')
      .limit(500);

    if (error) {
      area.innerHTML = `<div class="notice error">Could not load parties: ${esc(error.message)}</div>`;
      return;
    }

    if (!data?.length) {
      area.innerHTML = '<div class="empty-state">No customers or suppliers yet. Select “Add party” to create one.</div>';
      return;
    }

    // Sales can view/add parties, but activate/deactivate is CEO/accounts.
    const canToggle = !isSales();
    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th><th>Name</th><th>Type</th>
              <th>Phone</th><th>City</th><th>Status</th>${canToggle ? '<th>Action</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${data.map(p => `
              <tr>
                <td>${esc(p.party_code)}</td>
                <td>${esc(p.display_name)}</td>
                <td>${p.is_customer ? 'Customer' : ''}${p.is_customer && p.is_supplier ? ' / ' : ''}${p.is_supplier ? 'Supplier' : ''}</td>
                <td>${esc(p.phone || '—')}</td>
                <td>${esc(p.city || '—')}</td>
                <td>${p.is_active ? 'Active' : 'Inactive'}</td>
                ${canToggle ? `<td>
                  <button class="secondary" data-party-toggle="${esc(p.id)}" data-active="${p.is_active}">
                    ${p.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    area.querySelectorAll('[data-party-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const active = btn.dataset.active === 'true';
        const { error } = await db
          .from('skyora_parties')
          .update({ is_active: !active, updated_at: new Date().toISOString() })
          .eq('id', btn.dataset.partyToggle);

        if (error) {
          setStatus(error.message, true);
          return;
        }

        setStatus('Party status updated.');
        loadParties();
      };
    });
  }

  function partyForm() {
    const area = document.querySelector('#party-form');

    area.innerHTML = `
      <form id="party-entry" class="record-form">
        <h3>Add customer / supplier</h3>
        <div class="form-grid">
          <label>Party code<input name="party_code" required maxlength="40" placeholder="PTY-001"></label>
          <label>Display name<input name="display_name" required maxlength="180" placeholder="Customer or supplier name"></label>
          <label>Legal name<input name="legal_name" maxlength="180"></label>
          <label>Party type
            <select name="party_kind">
              <option value="individual">Individual</option>
              <option value="company">Company</option>
            </select>
          </label>
          <label>Phone<input name="phone" maxlength="40"></label>
          <label>Email<input name="email" type="email" maxlength="180"></label>
          <label>Tax number<input name="tax_number" maxlength="80"></label>
          <label>Country code<input name="country_code" value="PK" maxlength="2"></label>
          <label>City<input name="city" maxlength="100"></label>
        </div>
        <label>Address<textarea name="address" rows="2"></textarea></label>
        <label>Notes<textarea name="notes" rows="2"></textarea></label>
        <div class="form-grid">
          <label><input type="checkbox" name="is_customer" checked> Customer</label>
          <label><input type="checkbox" name="is_supplier"> Supplier</label>
        </div>
        <div class="form-actions">
          <button class="primary" type="submit">Save party</button>
          <button class="secondary" type="button" id="cancel-party">Cancel</button>
        </div>
        <p id="party-status"></p>
      </form>`;

    document.querySelector('#cancel-party').onclick = () => {
      area.innerHTML = '';
    };

    document.querySelector('#party-entry').onsubmit = async e => {
      e.preventDefault();

      const f = new FormData(e.currentTarget);
      const isCustomer = f.get('is_customer') === 'on';
      const isSupplier = f.get('is_supplier') === 'on';
      const status = document.querySelector('#party-status');

      if (!isCustomer && !isSupplier) {
        status.textContent = 'Select Customer, Supplier, or both.';
        return;
      }

      const payload = {
        party_code: String(f.get('party_code')).trim(),
        display_name: String(f.get('display_name')).trim(),
        legal_name: String(f.get('legal_name') || '').trim() || null,
        party_kind: String(f.get('party_kind')),
        is_customer: isCustomer,
        is_supplier: isSupplier,
        phone: String(f.get('phone') || '').trim() || null,
        email: String(f.get('email') || '').trim() || null,
        tax_number: String(f.get('tax_number') || '').trim() || null,
        country_code: String(f.get('country_code') || 'PK').trim().toUpperCase(),
        city: String(f.get('city') || '').trim() || null,
        address: String(f.get('address') || '').trim() || null,
        notes: String(f.get('notes') || '').trim() || null,
        created_by: currentUser.id
      };

      status.textContent = 'Saving…';

      const { error } = await db.from('skyora_parties').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      setStatus('Party saved.');
      loadParties();
    };
  }

  // ---- Bank / Cash accounts (CEO / accounts) -----------------------------
  function financialAccountsWorkspace(kind) {
    const isBank = kind === 'banks';
    const label = isBank ? 'Bank Accounts' : 'Cash Accounts';
    const accountKind = isBank ? 'bank' : 'cash';

    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">FINANCIAL MASTER DATA</span>
            <h2>${esc(label)}</h2>
            <p class="muted">Bank and cash accounts are stored in the shared financial accounts register.</p>
          </div>
          <button class="primary" id="add-financial">+ Add ${isBank ? 'bank' : 'cash'} account</button>
        </div>
        <div id="financial-form"></div>
        <div id="financial-list"><p class="muted">Loading accounts…</p></div>
      </section>`;

    document.querySelector('#add-financial').onclick = () =>
      financialAccountForm(accountKind);

    loadFinancialAccounts(accountKind);
  }

  async function loadFinancialAccounts(kind) {
    const area = document.querySelector('#financial-list');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_financial_accounts')
      .select('*')
      .eq('account_kind', kind)
      .order('account_code')
      .limit(300);

    if (error) {
      area.innerHTML = `<div class="notice error">Could not load ${esc(kind)} accounts: ${esc(error.message)}</div>`;
      return;
    }

    if (!data?.length) {
      area.innerHTML = `<div class="empty-state">No ${esc(kind)} accounts yet. Use the Add button to create one.</div>`;
      return;
    }

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th><th>Account name</th>
              ${kind === 'bank' ? '<th>Bank</th><th>Account title</th><th>Masked number</th>' : ''}
              <th>Currency</th><th>Opening balance</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.map(a => `
              <tr>
                <td>${esc(a.account_code)}</td>
                <td>${esc(a.account_name)}</td>
                ${kind === 'bank' ? `
                  <td>${esc(a.bank_name || '—')}</td>
                  <td>${esc(a.account_title || '—')}</td>
                  <td>${esc(a.account_number_masked || '—')}</td>
                ` : ''}
                <td>${esc(a.currency)}</td>
                <td>${esc(fmtPKR(a.opening_balance))}</td>
                <td><span class="status-pill">${a.is_active ? 'Active' : 'Inactive'}</span></td>
                <td>
                  <button class="secondary" data-fin-toggle="${esc(a.id)}" data-active="${a.is_active}">
                    ${a.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    area.querySelectorAll('[data-fin-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const active = btn.dataset.active === 'true';

        const { error } = await db
          .from('skyora_financial_accounts')
          .update({ is_active: !active, updated_at: new Date().toISOString() })
          .eq('id', btn.dataset.finToggle);

        if (error) {
          setStatus(error.message, true);
          return;
        }

        setStatus('Account status updated.');
        loadFinancialAccounts(kind);
      };
    });
  }

  function financialAccountForm(kind) {
    const isBank = kind === 'bank';
    const area = document.querySelector('#financial-form');

    area.innerHTML = `
      <form id="financial-entry" class="record-form">
        <h3>New ${isBank ? 'bank' : 'cash'} account</h3>
        <div class="form-grid">
          <label>Account code<input name="account_code" required maxlength="40" placeholder="${isBank ? 'BANK-001' : 'CASH-ISB-001'}"></label>
          <label>Account name<input name="account_name" required maxlength="180" placeholder="${isBank ? 'Main bank account' : 'Islamabad cash'}"></label>
          ${isBank ? `
            <label>Bank name<input name="bank_name" required maxlength="120"></label>
            <label>Bank branch<input name="bank_branch" maxlength="120"></label>
            <label>Account title<input name="account_title" maxlength="180"></label>
            <label>Account number (masked only)<input name="account_number_masked" maxlength="80" placeholder="****1234"></label>
            <label>IBAN (masked only)<input name="iban_masked" maxlength="80" placeholder="PK** **** **** ****"></label>
          ` : ''}
          <label>Currency
            <select name="currency">
              <option>PKR</option><option>USD</option><option>SAR</option>
              <option>AED</option><option>GBP</option><option>EUR</option>
            </select>
          </label>
          <label>Opening balance<input name="opening_balance" type="number" min="0" step="0.01" value="0" required></label>
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="1000"></textarea></label>
        <div class="form-actions">
          <button class="primary" type="submit">Save account</button>
          <button class="secondary" type="button" id="cancel-financial">Cancel</button>
        </div>
        <p id="financial-status"></p>
      </form>`;

    document.querySelector('#cancel-financial').onclick = () => {
      area.innerHTML = '';
    };

    document.querySelector('#financial-entry').onsubmit = async e => {
      e.preventDefault();

      const f = new FormData(e.currentTarget);

      const payload = {
        account_code: String(f.get('account_code')).trim(),
        account_name: String(f.get('account_name')).trim(),
        account_kind: kind,
        currency: String(f.get('currency')),
        opening_balance: Number(f.get('opening_balance') || 0),
        notes: String(f.get('notes') || '').trim() || null,
        created_by: currentUser.id
      };

      if (isBank) {
        payload.bank_name = String(f.get('bank_name') || '').trim() || null;
        payload.bank_branch = String(f.get('bank_branch') || '').trim() || null;
        payload.account_title = String(f.get('account_title') || '').trim() || null;
        payload.account_number_masked = String(f.get('account_number_masked') || '').trim() || null;
        payload.iban_masked = String(f.get('iban_masked') || '').trim() || null;
      }

      const status = document.querySelector('#financial-status');
      status.textContent = 'Saving…';

      const { error } = await db.from('skyora_financial_accounts').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      setStatus('Account saved.');
      loadFinancialAccounts(kind);
    };
  }

  // ---- Bookings workspace ------------------------------------------------
  // Sales reads ONLY skyora_bookings_sales (own bookings, no supplier_cost /
  // margin columns). CEO/accounts read skyora_bookings. Creation for every
  // role goes through the create_booking RPC (sales cost ignored server-side).
  let bookingServiceFilter = '';

  async function bookingsWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">${isSales() ? 'MY SALES' : 'OPERATIONS'}</span>
            <h2>${isSales() ? 'My Bookings' : 'Bookings'}</h2>
            <p class="muted">Tickets, Umrah, tours, visa and corporate — sab ek jagah.</p>
          </div>
          <button class="primary" id="add-booking">+ Add booking</button>
        </div>
        <div class="filter-tabs" id="service-tabs">
          <button class="tab-btn ${bookingServiceFilter === '' ? 'selected' : ''}" data-service="">All services</button>
          ${SERVICE_TYPES.map(([v, label]) =>
            `<button class="tab-btn ${bookingServiceFilter === v ? 'selected' : ''}" data-service="${esc(v)}">${esc(label)}</button>`
          ).join('')}
        </div>
        <div id="booking-form"></div>
        <div id="booking-list"><p class="muted">Loading bookings…</p></div>
      </section>`;

    document.querySelectorAll('#service-tabs .tab-btn').forEach(b => {
      b.onclick = () => {
        bookingServiceFilter = b.dataset.service;
        document.querySelectorAll('#service-tabs .tab-btn').forEach(x =>
          x.classList.toggle('selected', x === b));
        loadBookings();
      };
    });

    document.querySelector('#add-booking').onclick = () => bookingForm();

    await fetchParties(); // customer/supplier name lookup + form selects
    if (activeModule === 'bookings') loadBookings();
  }

  async function loadBookings() {
    const area = document.querySelector('#booking-list');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading bookings…</p>';

    const baseCols = 'id, booking_ref, service_type, customer_id, supplier_id, ' +
      'passenger_name, route_or_package, pnr_or_reference, travel_date, return_date, ' +
      'status, selling_price, currency, notes, created_by, created_at';
    // Supplier cost + margin columns are selected/shown for CEO only.
    const cols = isCeo() ? baseCols + ', supplier_cost, margin' : baseCols;
    const source = isSales() ? 'skyora_bookings_sales' : 'skyora_bookings';

    let q = db.from(source).select(cols)
      .order('created_at', { ascending: false }).limit(200);
    if (bookingServiceFilter) q = q.eq('service_type', bookingServiceFilter);

    const { data, error } = await q;
    if (!document.querySelector('#booking-list')) return;

    if (error) {
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING)
        : 'Could not load bookings: ' + esc(error.message)}</div>`;
      return;
    }

    bookingCache = data || [];
    if (!bookingCache.length) {
      area.innerHTML = '<div class="empty-state">No bookings yet for this filter. Use “Add booking” to create one.</div>';
      return;
    }

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ref</th><th>Service</th><th>Customer</th><th>Passenger</th>
              <th>Route / Package</th><th>Travel date</th><th>Status</th>
              <th>Selling price</th>
              ${isCeo() ? '<th>Supplier cost</th><th>Margin</th>' : ''}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${bookingCache.map((b, i) => `
              <tr>
                <td>${esc(b.booking_ref || '—')}</td>
                <td>${esc(serviceLabel(b.service_type))}</td>
                <td>${esc(partyMap.get(b.customer_id) || '—')}</td>
                <td>${esc(b.passenger_name || '—')}</td>
                <td>${esc(b.route_or_package || '—')}</td>
                <td>${esc(b.travel_date || '—')}</td>
                <td><span class="status-pill">${esc(b.status || '—')}</span></td>
                <td>${esc(fmtPKR(b.selling_price))}</td>
                ${isCeo() ? `<td>${esc(fmtPKR(b.supplier_cost))}</td><td>${esc(fmtPKR(b.margin))}</td>` : ''}
                <td><button class="secondary" data-invoice="${i}">Invoice</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    area.querySelectorAll('[data-invoice]').forEach(btn => {
      btn.onclick = () => openInvoice(bookingCache[Number(btn.dataset.invoice)]);
    });
  }

  function bookingForm() {
    const area = document.querySelector('#booking-form');
    // Supplier cost field: CEO + accounts (accounts needs it for payable
    // entry). Margin is never an input and is displayed to CEO only.
    const showCost = !isSales();

    area.innerHTML = `
      <form id="booking-entry" class="record-form">
        <h3>New booking</h3>
        <div class="form-grid">
          <label>Service
            <select name="service_type" required>
              ${SERVICE_TYPES.map(([v, label]) =>
                `<option value="${esc(v)}" ${bookingServiceFilter === v ? 'selected' : ''}>${esc(label)}</option>`
              ).join('')}
            </select>
          </label>
          <label>Customer
            <select name="customer_id">${partyOptions(p => p.is_customer, '— Select customer —')}</select>
          </label>
          <label>Supplier
            <select name="supplier_id">${partyOptions(p => p.is_supplier, '— Select supplier —')}</select>
          </label>
          <label>Passenger name<input name="passenger_name" required maxlength="180" placeholder="Passenger / applicant name"></label>
          <label>Route / Package<input name="route_or_package" maxlength="240" placeholder="e.g. ISB–DXB return / 15-day Umrah package"></label>
          <label>PNR / Reference<input name="pnr_or_reference" maxlength="80" placeholder="PNR or supplier reference"></label>
          <label>Travel date<input name="travel_date" type="date"></label>
          <label>Return date<input name="return_date" type="date"></label>
          <label>Status
            <select name="status">
              ${BOOKING_STATUSES.map(s =>
                `<option value="${esc(s)}" ${s === 'confirmed' ? 'selected' : ''}>${esc(s)}</option>`
              ).join('')}
            </select>
          </label>
          <label>Selling price (PKR)<input name="selling_price" type="number" min="0" step="0.01" value="0" required></label>
          ${showCost ? '<label>Supplier cost (PKR)<input name="supplier_cost" type="number" min="0" step="0.01" value="0"></label>' : ''}
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="2000"></textarea></label>
        ${!partyList.length ? '<p class="muted">Note: customers/suppliers list khaali hai — pehle Customers &amp; Suppliers mein party add karein.</p>' : ''}
        <div class="form-actions">
          <button class="primary" type="submit">Save booking</button>
          <button class="secondary" type="button" id="cancel-booking">Cancel</button>
        </div>
        <p id="booking-status"></p>
      </form>`;

    document.querySelector('#cancel-booking').onclick = () => { area.innerHTML = ''; };

    document.querySelector('#booking-entry').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = document.querySelector('#booking-status');
      status.textContent = 'Saving…';

      const { data, error } = await db.rpc('create_booking', {
        p_service_type: String(f.get('service_type')),
        p_customer_id: Number(f.get('customer_id')) || null,
        p_supplier_id: Number(f.get('supplier_id')) || null,
        p_passenger_name: String(f.get('passenger_name') || '').trim(),
        p_route_or_package: String(f.get('route_or_package') || '').trim() || null,
        p_pnr_or_reference: String(f.get('pnr_or_reference') || '').trim() || null,
        p_travel_date: f.get('travel_date') || null,
        p_return_date: f.get('return_date') || null,
        p_status: String(f.get('status') || 'confirmed'),
        p_selling_price: Number(f.get('selling_price') || 0),
        // Sales has no cost field; server ignores sales cost regardless.
        p_supplier_cost: showCost ? Number(f.get('supplier_cost') || 0) : 0,
        p_notes: String(f.get('notes') || '').trim() || null
      });

      if (error) {
        status.textContent = looksLikeMissingSql(error)
          ? SQL_MISSING + ' Booking save nahi hui.'
          : error.message;
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      const ref = (row && typeof row === 'object')
        ? (row.booking_ref || row.ref || row.id || '')
        : (row || '');
      area.innerHTML = '';
      setStatus(ref ? `Booking saved. Ref: ${ref}` : 'Booking saved.');
      loadBookings();
    };
  }

  // ---- Printable sheet (invoice / payslip) -------------------------------
  function showPrintSheet(innerHtml) {
    document.querySelector('#print-sheet')?.remove();
    const div = document.createElement('div');
    div.id = 'print-sheet';
    div.className = 'print-sheet';
    div.innerHTML = `
      <div class="sheet-card">
        <div class="sheet-actions no-print">
          <button class="primary" data-print>Print</button>
          <button class="secondary" data-close>Close</button>
        </div>
        ${innerHtml}
      </div>`;
    document.body.appendChild(div);
    div.querySelector('[data-print]').onclick = () => window.print();
    div.querySelector('[data-close]').onclick = () => div.remove();
    div.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---- Invoice per booking ------------------------------------------------
  // Invoice shows selling price only — never supplier cost / margin,
  // for any role. Sales can invoice own bookings.
  async function openInvoice(booking) {
    if (!booking) return;
    setStatus('Invoice tayyar ho raha hai…');

    let invoiceNo = '';
    let invoiceDate = today();
    let saveNote = '';

    // Fetch existing invoice row if the table exists.
    let existing = null;
    try {
      const { data, error } = await db
        .from('skyora_invoices')
        .select('*')
        .eq('booking_id', booking.id)
        .limit(1);
      if (!error) existing = data?.[0] || null;
    } catch (_e) { /* table may not exist yet */ }

    if (existing) {
      invoiceNo = existing.invoice_no || '';
      invoiceDate = existing.invoice_date || existing.created_at?.slice(0, 10) || invoiceDate;
    } else {
      // Invoice number via RPC when available, else client fallback.
      try {
        const { data, error } = await db.rpc('next_invoice_no');
        if (!error && data) {
          const v = Array.isArray(data) ? data[0] : data;
          invoiceNo = (v && typeof v === 'object')
            ? String(v.next_invoice_no || v.invoice_no || '')
            : String(v);
        }
      } catch (_e) { /* fall through to client number */ }
      if (!invoiceNo) invoiceNo = 'SKY-' + Date.now();

      try {
        const { error } = await db.from('skyora_invoices').insert({
          invoice_no: invoiceNo,
          booking_id: booking.id,
          customer_id: booking.customer_id || null,
          invoice_date: invoiceDate,
          subtotal: Number(booking.selling_price || 0),
          status: 'issued',
          created_by: currentUser.id
        });
        if (error) saveNote = 'Invoice record database mein save nahi hua (' + error.message + '). Print phir bhi ho sakta hai.';
      } catch (_e) {
        saveNote = 'Invoice record database mein save nahi hua. Print phir bhi ho sakta hai.';
      }
    }

    // Paid amount from customer receipts against this booking.
    let paid = null;
    try {
      const { data, error } = await db
        .from('skyora_payments')
        .select('amount')
        .eq('booking_id', booking.id)
        .eq('payment_type', 'customer_receipt');
      if (!error) paid = (data || []).reduce((s, r) => s + Number(r.amount || 0), 0);
    } catch (_e) { paid = null; }

    const total = Number(booking.selling_price || 0);
    const customerName = partyMap.get(booking.customer_id) || '—';

    showPrintSheet(`
      <div class="invoice">
        <div class="invoice-head">
          <div>
            <div class="invoice-brand">SKYORA GLOBAL</div>
            <div class="invoice-sub">Travel &amp; Tourism</div>
          </div>
          <div class="invoice-meta">
            <b>INVOICE</b>
            <span>No: ${esc(invoiceNo)}</span>
            <span>Date: ${esc(invoiceDate)}</span>
            ${booking.booking_ref ? `<span>Booking ref: ${esc(booking.booking_ref)}</span>` : ''}
          </div>
        </div>
        <div class="invoice-block">
          <small>BILLED TO</small>
          <b>${esc(customerName)}</b>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Service</th><th>Passenger</th><th>Route / Package</th><th>Reference</th><th>Travel date</th><th>Amount</th></tr></thead>
            <tbody><tr>
              <td>${esc(serviceLabel(booking.service_type))}</td>
              <td>${esc(booking.passenger_name || '—')}</td>
              <td>${esc(booking.route_or_package || '—')}</td>
              <td>${esc(booking.pnr_or_reference || '—')}</td>
              <td>${esc(booking.travel_date || '—')}${booking.return_date ? ' → ' + esc(booking.return_date) : ''}</td>
              <td>${esc(fmtPKR(total))}</td>
            </tr></tbody>
          </table>
        </div>
        <div class="invoice-totals">
          <div><span>Total</span><b>${esc(fmtPKR(total))}</b></div>
          <div><span>Paid</span><b>${paid === null ? '—' : esc(fmtPKR(paid))}</b></div>
          <div class="invoice-balance"><span>Balance</span><b>${paid === null ? '—' : esc(fmtPKR(total - paid))}</b></div>
        </div>
        <p class="muted">Thank you for travelling with Skyora Global. Rates are subject to availability and change until ticket/package is issued.</p>
        ${saveNote ? `<p class="error no-print">${esc(saveNote)}</p>` : ''}
      </div>`);
    setStatus('Invoice ready.');
  }

  // ---- Payments & Expenses (CEO / accounts) ------------------------------
  const PAYMENT_TYPES = [
    ['customer_receipt', 'Customer receipt (paisa aaya)'],
    ['supplier_payment', 'Supplier payment (paisa gaya)'],
    ['expense', 'Expense'],
    ['other_income', 'Other income']
  ];
  const PAYMENT_METHODS = ['cash', 'bank', 'card', 'online', 'other'];

  async function paymentsWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">MONEY IN / OUT</span>
            <h2>Payments &amp; Expenses</h2>
            <p class="muted">Customer receipts, supplier payments aur roz ke expenses.</p>
          </div>
          <span class="currency-tag">PKR</span>
        </div>
        <div id="payment-forms"><p class="muted">Loading…</p></div>
        <h3>Recent payments</h3>
        <div id="payment-list"><p class="muted">Loading payments…</p></div>
        <h3>Recent expenses</h3>
        <div id="expense-list"><p class="muted">Loading expenses…</p></div>
      </section>`;

    const [accountsRes, bookingsRes] = await Promise.all([
      db.from('skyora_financial_accounts')
        .select('id, account_code, account_name, account_kind, is_active')
        .order('account_code').limit(300),
      db.from('skyora_bookings')
        .select('id, booking_ref, passenger_name, service_type')
        .order('created_at', { ascending: false }).limit(100),
      fetchParties()
    ]);
    if (activeModule !== 'payments') return;

    const accounts = accountsRes.error ? [] : (accountsRes.data || []);
    const recentBookings = bookingsRes.error ? [] : (bookingsRes.data || []);
    const accountOptions = `<option value="">— No account —</option>` + accounts.map(a =>
      `<option value="${esc(a.id)}">${esc(a.account_name)} (${esc(a.account_kind)})</option>`).join('');
    const bookingOptions = `<option value="">— No booking —</option>` + recentBookings.map(b =>
      `<option value="${esc(b.id)}">${esc(b.booking_ref || 'Booking')} — ${esc(b.passenger_name || '')} (${esc(serviceLabel(b.service_type))})</option>`).join('');
    const methodOptions = PAYMENT_METHODS.map(m =>
      `<option value="${esc(m)}">${esc(m)}</option>`).join('');

    document.querySelector('#payment-forms').innerHTML = `
      <form id="payment-entry" class="record-form">
        <h3>New payment / receipt</h3>
        <div class="form-grid">
          <label>Type
            <select name="payment_type">
              ${PAYMENT_TYPES.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('')}
            </select>
          </label>
          <label>Amount (PKR)<input name="amount" type="number" min="0.01" step="0.01" required></label>
          <label>Date<input name="payment_date" type="date" value="${today()}" required></label>
          <label>Method<select name="method">${methodOptions}</select></label>
          <label>Financial account<select name="financial_account_id">${accountOptions}</select></label>
          <label>Booking (optional)<select name="booking_id">${bookingOptions}</select></label>
          <label>Party (optional)<select name="party_id">${partyOptions(() => true, '— No party —')}</select></label>
          <label>Reference<input name="reference" maxlength="120" placeholder="Receipt / bank reference"></label>
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="2000"></textarea></label>
        <div class="form-actions"><button class="primary" type="submit">Save payment</button></div>
        <p id="payment-status"></p>
      </form>

      <form id="expense-entry" class="record-form">
        <h3>Quick expense</h3>
        <div class="form-grid">
          <label>Category
            <input name="category" required maxlength="80" list="expense-categories" placeholder="e.g. rent">
            <datalist id="expense-categories">
              <option value="rent"></option><option value="salaries"></option>
              <option value="utilities"></option><option value="transport"></option>
              <option value="marketing"></option><option value="office"></option>
              <option value="other"></option>
            </datalist>
          </label>
          <label>Amount (PKR)<input name="amount" type="number" min="0.01" step="0.01" required></label>
          <label>Date<input name="expense_date" type="date" value="${today()}" required></label>
          <label>Method<select name="method">${methodOptions}</select></label>
          <label>Financial account<select name="financial_account_id">${accountOptions}</select></label>
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="2000"></textarea></label>
        <div class="form-actions"><button class="primary" type="submit">Save expense</button></div>
        <p id="expense-status"></p>
      </form>`;

    document.querySelector('#payment-entry').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = document.querySelector('#payment-status');
      const amount = Number(f.get('amount') || 0);
      if (!(amount > 0)) { status.textContent = 'Amount 0 se zyada hona chahiye.'; return; }
      status.textContent = 'Saving…';

      const { error } = await db.from('skyora_payments').insert({
        booking_id: f.get('booking_id') || null,
        party_id: Number(f.get('party_id')) || null,
        payment_type: String(f.get('payment_type')),
        amount,
        payment_date: f.get('payment_date') || today(),
        method: String(f.get('method') || 'cash'),
        financial_account_id: f.get('financial_account_id') || null,
        reference: String(f.get('reference') || '').trim() || null,
        notes: String(f.get('notes') || '').trim() || null,
        created_by: currentUser.id
      });

      if (error) {
        status.textContent = looksLikeMissingSql(error)
          ? SQL_MISSING + ' Payment save nahi hui.' : error.message;
        return;
      }
      status.textContent = 'Payment saved.';
      e.currentTarget.reset();
      loadPayments();
    };

    document.querySelector('#expense-entry').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = document.querySelector('#expense-status');
      const amount = Number(f.get('amount') || 0);
      if (!(amount > 0)) { status.textContent = 'Amount 0 se zyada hona chahiye.'; return; }
      status.textContent = 'Saving…';

      const { error } = await db.from('skyora_expenses').insert({
        category: String(f.get('category') || '').trim(),
        amount,
        expense_date: f.get('expense_date') || today(),
        method: String(f.get('method') || 'cash'),
        financial_account_id: f.get('financial_account_id') || null,
        notes: String(f.get('notes') || '').trim() || null,
        created_by: currentUser.id
      });

      if (error) {
        status.textContent = looksLikeMissingSql(error)
          ? SQL_MISSING + ' Expense save nahi hua.' : error.message;
        return;
      }
      status.textContent = 'Expense saved.';
      e.currentTarget.reset();
      loadExpenses();
    };

    loadPayments();
    loadExpenses();
  }

  async function loadPayments() {
    const area = document.querySelector('#payment-list');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_payments')
      .select('id, booking_id, party_id, payment_type, amount, payment_date, method, reference, notes')
      .order('payment_date', { ascending: false })
      .limit(100);

    if (!document.querySelector('#payment-list')) return;
    if (error) {
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING) : esc(error.message)}</div>`;
      return;
    }
    if (!data?.length) {
      area.innerHTML = '<div class="empty-state">No payments yet.</div>';
      return;
    }

    const typeLabel = t => (PAYMENT_TYPES.find(([v]) => v === t) || [null, t || '—'])[1];
    area.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Type</th><th>Party</th><th>Amount</th><th>Method</th><th>Reference</th><th>Notes</th></tr></thead>
        <tbody>
          ${data.map(p => `<tr>
            <td>${esc(p.payment_date || '—')}</td>
            <td>${esc(typeLabel(p.payment_type))}</td>
            <td>${esc(partyMap.get(p.party_id) || '—')}</td>
            <td>${esc(fmtPKR(p.amount))}</td>
            <td>${esc(p.method || '—')}</td>
            <td>${esc(p.reference || '—')}</td>
            <td>${esc(p.notes || '—')}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
  }

  async function loadExpenses() {
    const area = document.querySelector('#expense-list');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .limit(50);

    if (!document.querySelector('#expense-list')) return;
    if (error) {
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING) : esc(error.message)}</div>`;
      return;
    }
    if (!data?.length) {
      area.innerHTML = '<div class="empty-state">No expenses yet.</div>';
      return;
    }

    area.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Category</th><th>Amount</th><th>Method</th><th>Notes</th></tr></thead>
        <tbody>
          ${data.map(x => `<tr>
            <td>${esc(x.expense_date || x.payment_date || x.date || '—')}</td>
            <td>${esc(x.category || '—')}</td>
            <td>${esc(fmtPKR(x.amount))}</td>
            <td>${esc(x.method || '—')}</td>
            <td>${esc(x.notes || '—')}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
  }

  // ---- Employees & Payroll (CEO / accounts; sales no access) -------------
  // Column names assumed from the Phase 1 contract wording; reads tolerate
  // common aliases, writes use: employee_code, full_name, job_title, phone,
  // monthly_salary, join_date, status / payroll_month / basic_salary,
  // allowances, deductions, net_salary.
  const empCode = e => e.employee_code || e.code || '—';
  const empName = e => e.full_name || e.name || '—';
  const empTitle = e => e.role_title || e.job_title || e.role || e.title || '—';
  const empSalary = e => Number(e.monthly_salary ?? e.salary ?? 0);
  const empJoin = e => e.join_date || e.joining_date || e.hire_date || '—';
  const empActive = e =>
    e.is_active !== false && String(e.status || 'active').toLowerCase() === 'active';

  let employeeCache = [];

  function employeesWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">TEAM</span>
            <h2>Employees &amp; Payroll</h2>
            <p class="muted">Employee records, monthly payroll aur payslips.</p>
          </div>
          <button class="primary" id="add-employee">+ Add employee</button>
        </div>
        <div id="employee-form"></div>
        <div id="employee-list"><p class="muted">Loading employees…</p></div>

        <h3>Monthly payroll</h3>
        <div class="form-grid">
          <label>Month<input id="payroll-month" type="month" value="${thisMonth()}"></label>
          <label>&nbsp;<button class="secondary" id="generate-payroll" type="button">Generate from active employees</button></label>
        </div>
        <div id="payroll-draft"></div>
        <h3>Saved payroll items</h3>
        <div id="payroll-items"><p class="muted">Loading payroll…</p></div>
      </section>`;

    document.querySelector('#add-employee').onclick = () => employeeForm();
    document.querySelector('#generate-payroll').onclick = () => generatePayroll();
    // Employees first so payroll item rows can show employee names.
    loadEmployees().then(() => loadPayrollItems());
  }

  async function loadEmployees() {
    const area = document.querySelector('#employee-list');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_employees').select('*').limit(300);

    if (!document.querySelector('#employee-list')) return;
    if (error) {
      employeeCache = [];
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING) : esc(error.message)}</div>`;
      return;
    }

    employeeCache = data || [];
    if (!employeeCache.length) {
      area.innerHTML = '<div class="empty-state">No employees yet. Use “Add employee”.</div>';
      return;
    }

    area.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Name</th><th>Role / Title</th><th>Phone</th><th>Monthly salary</th><th>Join date</th><th>Status</th></tr></thead>
        <tbody>
          ${employeeCache.map(e => `<tr>
            <td>${esc(empCode(e))}</td>
            <td>${esc(empName(e))}</td>
            <td>${esc(empTitle(e))}</td>
            <td>${esc(e.phone || '—')}</td>
            <td>${esc(fmtPKR(empSalary(e)))}</td>
            <td>${esc(empJoin(e))}</td>
            <td><span class="status-pill">${esc(e.status || (e.is_active === false ? 'inactive' : 'active'))}</span></td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
  }

  function employeeForm() {
    const area = document.querySelector('#employee-form');
    area.innerHTML = `
      <form id="employee-entry" class="record-form">
        <h3>Add employee</h3>
        <div class="form-grid">
          <label>Employee code<input name="employee_code" required maxlength="40" placeholder="EMP-001"></label>
          <label>Full name<input name="full_name" required maxlength="180"></label>
          <label>Role / Title<input name="job_title" maxlength="120" placeholder="e.g. Sales Executive"></label>
          <label>Phone<input name="phone" maxlength="40"></label>
          <label>Monthly salary (PKR)<input name="monthly_salary" type="number" min="0" step="0.01" value="0" required></label>
          <label>Join date<input name="join_date" type="date" value="${today()}"></label>
          <label>Status
            <select name="status"><option value="active">active</option><option value="inactive">inactive</option></select>
          </label>
        </div>
        <div class="form-actions">
          <button class="primary" type="submit">Save employee</button>
          <button class="secondary" type="button" id="cancel-employee">Cancel</button>
        </div>
        <p id="employee-status"></p>
      </form>`;

    document.querySelector('#cancel-employee').onclick = () => { area.innerHTML = ''; };

    document.querySelector('#employee-entry').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = document.querySelector('#employee-status');
      status.textContent = 'Saving…';

      const { error } = await db.from('skyora_employees').insert({
        employee_code: String(f.get('employee_code')).trim(),
        full_name: String(f.get('full_name')).trim(),
        role_title: String(f.get('job_title') || '').trim() || null,
        phone: String(f.get('phone') || '').trim() || null,
        monthly_salary: Number(f.get('monthly_salary') || 0),
        join_date: f.get('join_date') || null,
        status: String(f.get('status') || 'active'),
        created_by: currentUser.id
      });

      if (error) {
        status.textContent = looksLikeMissingSql(error)
          ? SQL_MISSING + ' Employee save nahi hua.' : error.message;
        return;
      }
      area.innerHTML = '';
      setStatus('Employee saved.');
      loadEmployees();
    };
  }

  function generatePayroll() {
    const area = document.querySelector('#payroll-draft');
    const month = document.querySelector('#payroll-month').value || thisMonth();
    const active = employeeCache.filter(empActive);

    if (!active.length) {
      area.innerHTML = '<div class="empty-state">Koi active employee nahi mila. Pehle employee add karein.</div>';
      return;
    }

    payrollDraft = active.map(e => ({
      employee_id: e.id, name: empName(e), basic: empSalary(e)
    }));

    area.innerHTML = `
      <p class="muted">Payroll for ${esc(month)} — allowances/deductions likh kar net check karein, phir save karein.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Employee</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net</th><th>Payslip</th></tr></thead>
        <tbody>
          ${payrollDraft.map((d, i) => `<tr>
            <td>${esc(d.name)}</td>
            <td>${esc(fmtPKR(d.basic))}</td>
            <td><input type="number" min="0" step="0.01" value="0" data-allow="${i}" class="pay-input"></td>
            <td><input type="number" min="0" step="0.01" value="0" data-deduct="${i}" class="pay-input"></td>
            <td><b data-net="${i}">${esc(fmtPKR(d.basic))}</b></td>
            <td><button class="secondary" type="button" data-draft-payslip="${i}">Payslip</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>
      <div class="form-actions">
        <button class="primary" type="button" id="save-payroll">Save payroll run</button>
      </div>
      <p id="payroll-status"></p>`;

    const readRow = i => {
      const allow = Number(area.querySelector(`[data-allow="${i}"]`)?.value || 0);
      const deduct = Number(area.querySelector(`[data-deduct="${i}"]`)?.value || 0);
      return { allow, deduct, net: payrollDraft[i].basic + allow - deduct };
    };
    const refreshNet = i => {
      const cell = area.querySelector(`[data-net="${i}"]`);
      if (cell) cell.textContent = fmtPKR(readRow(i).net);
    };
    area.querySelectorAll('.pay-input').forEach(inp => {
      inp.oninput = () => refreshNet(Number(inp.dataset.allow ?? inp.dataset.deduct));
    });
    area.querySelectorAll('[data-draft-payslip]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.draftPayslip);
        const r = readRow(i);
        openPayslip({
          name: payrollDraft[i].name, month,
          basic: payrollDraft[i].basic, allowances: r.allow,
          deductions: r.deduct, net: r.net
        });
      };
    });

    document.querySelector('#save-payroll').onclick = async () => {
      const status = document.querySelector('#payroll-status');
      status.textContent = 'Saving payroll…';
      const items = payrollDraft.map((d, i) => {
        const r = readRow(i);
        return {
          employee_id: d.employee_id,
          basic_salary: d.basic,
          allowances: r.allow,
          deductions: r.deduct,
        };
      });
      const totalNet = items.reduce((s, x) => s + (x.basic_salary + x.allowances - x.deductions), 0);

      const { data: run, error: runError } = await db
        .from('skyora_payroll_runs')
        .insert({
          payroll_month: month + '-01',
          status: 'draft',
          total_amount: totalNet,
          created_by: currentUser.id
        })
        .select().single();

      if (runError) {
        status.textContent = looksLikeMissingSql(runError)
          ? SQL_MISSING + ' Payroll save nahi hua.' : runError.message;
        return;
      }

      const { error: itemsError } = await db
        .from('skyora_payroll_items')
        .insert(items.map(x => ({ ...x, run_id: run.id, created_by: currentUser.id })));

      if (itemsError) {
        status.textContent = 'Payroll run ban gaya lekin items save nahi hue: ' + itemsError.message;
        return;
      }

      status.textContent = `Payroll saved for ${month}. Total net: ${fmtPKR(totalNet)}`;
      loadPayrollItems();
    };
  }

  async function loadPayrollItems() {
    const area = document.querySelector('#payroll-items');
    if (!area) return;

    const { data, error } = await db
      .from('skyora_payroll_items').select('*').limit(200);

    if (!document.querySelector('#payroll-items')) return;
    if (error) {
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING) : esc(error.message)}</div>`;
      return;
    }

    payrollItemCache = data || [];
    if (!payrollItemCache.length) {
      area.innerHTML = '<div class="empty-state">No saved payroll items yet.</div>';
      return;
    }

    const nameOf = id => {
      const e = employeeCache.find(x => x.id === id);
      return e ? empName(e) : '—';
    };
    const basic = x => Number(x.basic_salary ?? x.basic ?? 0);
    const net = x => Number(x.net_pay ?? x.net_salary ?? x.net ?? (basic(x) + Number(x.allowances || 0) - Number(x.deductions || 0)));

    area.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Employee</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net</th><th>Payslip</th></tr></thead>
        <tbody>
          ${payrollItemCache.map((x, i) => `<tr>
            <td>${esc(nameOf(x.employee_id))}</td>
            <td>${esc(fmtPKR(basic(x)))}</td>
            <td>${esc(fmtPKR(x.allowances))}</td>
            <td>${esc(fmtPKR(x.deductions))}</td>
            <td><b>${esc(fmtPKR(net(x)))}</b></td>
            <td><button class="secondary" data-payslip="${i}">Payslip</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;

    area.querySelectorAll('[data-payslip]').forEach(btn => {
      btn.onclick = () => {
        const x = payrollItemCache[Number(btn.dataset.payslip)];
        openPayslip({
          name: nameOf(x.employee_id),
          month: String(x.payroll_month || x.month || '').slice(0, 7) || '—',
          basic: basic(x),
          allowances: Number(x.allowances || 0),
          deductions: Number(x.deductions || 0),
          net: net(x)
        });
      };
    });
  }

  function openPayslip(p) {
    showPrintSheet(`
      <div class="invoice">
        <div class="invoice-head">
          <div>
            <div class="invoice-brand">SKYORA GLOBAL</div>
            <div class="invoice-sub">Travel &amp; Tourism</div>
          </div>
          <div class="invoice-meta">
            <b>PAYSLIP</b>
            <span>Month: ${esc(p.month)}</span>
          </div>
        </div>
        <div class="invoice-block">
          <small>EMPLOYEE</small>
          <b>${esc(p.name)}</b>
        </div>
        <div class="invoice-totals payslip-totals">
          <div><span>Basic salary</span><b>${esc(fmtPKR(p.basic))}</b></div>
          <div><span>Allowances</span><b>${esc(fmtPKR(p.allowances))}</b></div>
          <div><span>Deductions</span><b>${esc(fmtPKR(p.deductions))}</b></div>
          <div class="invoice-balance"><span>Net pay</span><b>${esc(fmtPKR(p.net))}</b></div>
        </div>
      </div>`);
  }

  // ---- Monthly service report --------------------------------------------
  // CEO: full incl. cost/margin/receipts. Accounts: count + sales only.
  // Sales: own sales only (RPC must scope server-side). Margin CEO only.
  function reportsWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">REPORTS</span>
            <h2>Monthly Service Report</h2>
            <p class="muted">${isSales() ? 'Aapki apni monthly sales, service ke hisaab se.'
              : 'Month-wise bookings aur sales, service ke hisaab se.'}</p>
          </div>
          <span class="currency-tag">PKR</span>
        </div>
        <div class="form-grid">
          <label>Month<input id="report-month" type="month" value="${thisMonth()}"></label>
          <label>&nbsp;<button class="primary" id="load-report" type="button">Load report</button></label>
        </div>
        <div id="report-area"><p class="muted">Loading report…</p></div>
      </section>`;

    document.querySelector('#load-report').onclick = () => loadMonthlyReport();
    loadMonthlyReport();
  }

  async function loadMonthlyReport() {
    const area = document.querySelector('#report-area');
    if (!area) return;
    const month = document.querySelector('#report-month')?.value || thisMonth();
    area.innerHTML = '<p class="muted">Loading report…</p>';

    const { data, error } = await db.rpc('skyora_monthly_service_report', {
      p_month: month + '-01'
    });

    if (!document.querySelector('#report-area')) return;
    if (error) {
      area.innerHTML = `<div class="notice error">${looksLikeMissingSql(error)
        ? esc(SQL_MISSING) : esc(error.message)}</div>`;
      return;
    }

    const rows = Array.isArray(data) ? data : (data ? [data] : []);
    const byType = {};
    rows.forEach(r => { byType[r.service_type] = r; });
    const blank = { bookings_count: 0, sales_total: 0, cost_total: 0, margin_total: 0, receipts_total: 0 };
    const get = t => byType[t] || blank;
    const sum = types => types.reduce((acc, t) => {
      const r = get(t);
      acc.bookings_count += Number(r.bookings_count || 0);
      acc.sales_total += Number(r.sales_total || 0);
      acc.cost_total += Number(r.cost_total || 0);
      acc.margin_total += Number(r.margin_total || 0);
      acc.receipts_total += Number(r.receipts_total || 0);
      return acc;
    }, { ...blank });

    const line = (label, r, cls = '') => `<tr class="${cls}">
      <td>${esc(label)}</td>
      <td>${esc(r.bookings_count ?? 0)}</td>
      <td>${esc(fmtPKR(r.sales_total))}</td>
      ${isCeo() ? `<td>${esc(fmtPKR(r.cost_total))}</td><td>${esc(fmtPKR(r.margin_total))}</td><td>${esc(fmtPKR(r.receipts_total))}</td>` : ''}
    </tr>`;

    const all = SERVICE_TYPES.map(([v]) => v);
    area.innerHTML = `
      <p class="muted">Month: ${esc(month)}</p>
      <div class="table-wrap"><table>
        <thead><tr>
          <th>Service</th><th>Bookings</th><th>Sales</th>
          ${isCeo() ? '<th>Supplier cost</th><th>Margin</th><th>Receipts</th>' : ''}
        </tr></thead>
        <tbody>
          ${line('Tickets', sum(['ticket_local', 'ticket_international']), 'report-group')}
          ${line('— Local tickets', get('ticket_local'), 'report-sub')}
          ${line('— International tickets', get('ticket_international'), 'report-sub')}
          ${line('Umrah', get('umrah'), 'report-group')}
          ${line('Tours', sum(['tour_local', 'tour_international']), 'report-group')}
          ${line('— Local tours', get('tour_local'), 'report-sub')}
          ${line('— International tours', get('tour_international'), 'report-sub')}
          ${line('Visa', get('visa'), 'report-group')}
          ${line('Corporate', get('corporate'), 'report-group')}
          ${line('TOTAL', sum(all), 'report-total')}
        </tbody>
      </table></div>`;
  }

  // ---- Generic read-only table (finance reports) -------------------------
  function renderTable(area, title, rows) {
    if (!rows.length) {
      area.innerHTML = `<div class="empty-state"><h3>${esc(title)}</h3>No records to display yet.</div>`;
      return;
    }

    const cols = Object.keys(rows[0]);
    const moneyCol = c => /amount|balance|debit|credit|total|price|cost|margin|salary/i.test(c);

    area.innerHTML = `
      <h3>${esc(title)}</h3>
      <div class="table-wrap">
        <table>
          <thead><tr>${cols.map(c => `<th>${esc(c.replaceAll('_', ' '))}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                ${cols.map(c => `<td>${r[c] === null || r[c] === undefined
                  ? '—'
                  : (moneyCol(c) && !Number.isNaN(Number(r[c])) && r[c] !== ''
                      ? esc(fmtPKR(r[c]))
                      : esc(r[c]))}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
  }

  // ---- Boot (guarded against double-render) ------------------------------
  db.auth.onAuthStateChange((_event, session) => {
    handleAuth(session);
  });

  db.auth.getSession().then(({ data, error }) => {
    if (error) {
      if (!loginRendered && !currentUser) {
        loginRendered = true;
        login(error.message);
      }
    } else {
      handleAuth(data.session);
    }
  });
}
