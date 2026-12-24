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
    if (r === 'ceo') return 'ceo';
    if (r === 'accounts' || r === 'finance') return 'accounts';
    if (r === 'sales') return 'sales';
    return 'none'; // admin/employee/operations/hr/unknown: koi access nahi
  }
  const ROLE_LABELS = { ceo: 'CEO', accounts: 'Accounts', sales: 'Sales', none: 'No access' };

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

  const BOOKING_STATUSES = ['draft', 'pending', 'confirmed', 'approved', 'completed', 'cancelled'];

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
    { id: 'users', name: 'Users & Roles', icon: '🔐', roles: ['ceo'],
      desc: 'Employee roles CEO yahan se set karein (account Supabase se banta hai)' },
    { id: 'whatsapp', name: 'WhatsApp Service', icon: '💬', roles: ['ceo', 'accounts', 'sales'],
      desc: 'Customer ko WhatsApp message (free click-to-chat, koi API nahi)' },
    { id: 'assistant', name: 'Business Assistant', icon: '🤖', roles: ['ceo', 'accounts'],
      desc: 'Rule-based business summary (free, koi paid AI API nahi)' }
  ];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const fmtPKR = v => 'PKR ' + Number(v || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });

  const fmtDate = v => {
    if (!v) return '—';
    const d = new Date(String(v).slice(0, 10) + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? String(v)
      : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const fmtMonth = v => {
    const d = new Date(String(v).slice(0, 7) + '-01T00:00:00');
    return Number.isNaN(d.getTime()) ? String(v || '—')
      : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  };
  function amountInWords(n) {
    const ones = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
    const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
    const two = x => x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? ' ' + ones[x % 10] : '');
    const three = x => (x >= 100 ? ones[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
    let v = Math.round(Math.abs(Number(n || 0)));
    if (!v) return 'Zero Rupees Only';
    const parts = [];
    const crore = Math.floor(v / 10000000); v %= 10000000;
    const lakh = Math.floor(v / 100000); v %= 100000;
    const thousand = Math.floor(v / 1000); v %= 1000;
    if (crore) parts.push(three(crore) + ' Crore');
    if (lakh) parts.push(two(lakh) + ' Lakh');
    if (thousand) parts.push(two(thousand) + ' Thousand');
    if (v) parts.push(three(v));
    return parts.join(' ') + ' Rupees Only';
  }

  // Phase 3 helpers: CSV export (free, browser download), search, WhatsApp.
  function downloadCsv(filename, headers, rows) {
    const cell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replaceAll('"', '""') + '"'; };
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const searchBar = (id, placeholder) =>
    `<div class="toolbar"><input id="${id}" type="search" placeholder="${esc(placeholder)}"></div>`;
  function bindSearch(inputId, container) {
    const input = document.querySelector('#' + inputId);
    if (!input || !container) return;
    input.oninput = () => {
      const q = input.value.trim().toLowerCase();
      container.querySelectorAll('tbody tr').forEach(tr => {
        tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    };
  }
  // Pakistan number ko wa.me format mein: 03xx -> 923xx, +92 / 92 waisa hi.
  function waNumber(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0092')) d = d.slice(2);
    else if (d.startsWith('03') && d.length === 11) d = '92' + d.slice(1);
    if (d.length < 10 || d.length > 15) return '';
    return d;
  }
  const waLink = (phone, message) => {
    const n = waNumber(phone);
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : '';
  };

  let currentUser = null;
  let currentRole = 'none'; // least privilege until profile is loaded
  let profileName = '';
  let profileNotice = '';
  let activeModule = null;

  // Caches for invoice / payslip lookups (ids only in data attributes).
  let bookingCache = [];
  let partyList = [];
  let partyMap = new Map();
  let payrollItemCache = [];
  let payrollDraft = [];

  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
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
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---- Auth --------------------------------------------------------------
  // Public sign-up is removed: accounts are created by the CEO only
  // (Supabase Auth public sign-up must also stay disabled server-side).
  function login(message = '') {
    document.querySelector('#print-sheet')?.remove();
    app.innerHTML = `
      <main class="auth-wrap">
        <section class="panel auth">
          <div class="brand-mark">S</div>
          <h1>SKYORA GLOBAL</h1>
          <p class="muted">Travel &amp; Tourism • Business Management</p>
          <h2>Sign in</h2>
          <form id="login-form">
          <label>Email address</label>
          <input id="email" type="email" autocomplete="username" placeholder="you@example.com" required>
          <label>Password</label>
          <input id="password" type="password" autocomplete="current-password" placeholder="Password" required>
          <button id="signin" type="submit" class="primary full">Sign in</button>
          </form>
          <p class="muted">Accounts are created by CEO only.</p>
          <p id="auth-status">${esc(message)}</p>
        </section>
      </main>`;

    document.querySelector('#login-form').onsubmit = async ev => {
      ev.preventDefault();
      const btn = document.querySelector('#signin');
      btn.disabled = true; btn.textContent = 'Signing in…';
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        document.querySelector('#auth-status').textContent = error.message;
        btn.disabled = false; btn.textContent = 'Sign in';
      }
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
        currentRole = 'none';
        profileNotice = 'Aapka profile/role nahi mila — access band hai. CEO se profile/role set karwayen.';
        return;
      }
      profileName = data.full_name || '';
      currentRole = normalizeRole(data.role);
    } catch (_e) {
      currentRole = 'none';
      profileNotice = 'Profile load nahi hua — access band hai. CEO se rabta karein.';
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
      currentRole = 'none';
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
            <div><b>SKYORA GLOBAL</b><small>TRAVEL SMART WITH SKYORA</small></div>
          </div>
          <nav id="nav" aria-label="Main navigation"></nav>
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
          <p id="status" role="status" aria-live="polite"></p>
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
      : isSales() ? 'My Dashboard' : currentRole === 'accounts' ? 'Accounts Overview' : 'No Access';
    document.querySelector('#page-title').textContent = title;

    document.querySelectorAll('.nav-item').forEach(b =>
      b.classList.toggle('selected', b.dataset.id === 'home')
    );

    const mods = visibleModules();
    if (currentRole === 'none') {
      document.querySelector('#content').innerHTML = `
        <section class="panel workspace"><div class="notice error">
          <h2>Access band hai</h2>
          <p>Aapka role abhi set nahi hai. CEO se kahein ke woh Users &amp; Roles mein aapka role (sales / accounts) set karein, phir dobara login karein.</p>
        </div></section>`;
      return;
    }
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
      <div class="toolbar quick-actions">
        <button class="primary" data-quick="bookings">+ New booking</button>
        ${isSales() ? '' : '<button class="secondary" data-quick="payments">Record payment</button>'}
        <button class="secondary" data-quick="customers">Customers &amp; Suppliers</button>
        <button class="secondary" data-quick="whatsapp">WhatsApp customer</button>
        ${isSales() ? '' : '<button class="secondary" data-quick="assistant">Business summary</button>'}
      </div>
      <div id="dashboard-extra"><p class="muted">Loading recent bookings…</p></div>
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

    document.querySelectorAll('[data-quick]').forEach(b => {
      b.onclick = () => openModule(b.dataset.quick);
    });
    loadDashboardKpis();
    loadDashboardExtra();
  }

  async function loadDashboardExtra() {
    const area = document.querySelector('#dashboard-extra');
    if (!area) return;
    const stillHere = () => activeModule === 'home' && document.querySelector('#dashboard-extra') === area;
    await fetchParties();
    const source = isSales() ? 'skyora_bookings_sales' : 'skyora_bookings';
    const cols = 'id, booking_ref, service_type, customer_id, passenger_name, status, selling_price, travel_date, created_at' +
      (isCeo() ? ', supplier_cost' : '');
    const { data, error } = await db.from(source).select(cols)
      .order('created_at', { ascending: false }).limit(200);
    if (!stillHere()) return;
    if (error) { area.innerHTML = ''; return; }
    const rows = data || [];
    const recent = rows.slice(0, 5);
    let followUps = '';
    if (!isSales()) {
      const { data: inv } = await db.from('skyora_invoice_balances')
        .select('invoice_no, balance, status').gt('balance', 0).limit(200);
      const unpaid = (inv || []).filter(i => i.status !== 'cancelled');
      const unpaidTotal = unpaid.reduce((sum, i) => sum + Number(i.balance || 0), 0);
      const missingCost = isCeo()
        ? rows.filter(b => b.supplier_cost === null && b.status !== 'cancelled').length : null;
      followUps = `<section class="panel workspace"><h3>Pending follow-ups</h3>
        <p>Unpaid / partial invoices: <b>${unpaid.length}</b> — total balance <b>${esc(fmtPKR(unpaidTotal))}</b></p>
        ${missingCost !== null ? `<p>Supplier cost missing bookings: <b>${missingCost}</b> (margin tab tak provisional hai)</p>` : ''}
        <p>Pending bookings: <b>${rows.filter(b => b.status === 'pending').length}</b></p></section>`;
    }
    area.innerHTML = followUps + `<section class="panel workspace"><h3>Recent bookings</h3>
      ${recent.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Ref</th><th>Service</th><th>Customer</th><th>Passenger</th><th>Status</th><th>Selling price</th></tr></thead>
        <tbody>${recent.map(b => `<tr><td>${esc(b.booking_ref || '—')}</td>
          <td>${esc(serviceLabel(b.service_type))}</td>
          <td>${esc(partyMap.get(b.customer_id) || '—')}</td>
          <td>${esc(b.passenger_name || '—')}</td>
          <td><span class="status-pill">${esc(b.status || '—')}</span></td>
          <td>${esc(fmtPKR(b.selling_price))}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty-state">Abhi koi booking nahi.</div>'}</section>`;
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
        .select('selling_price, created_at, status')
        .limit(1000);
      if (!stillHere()) return;
      if (error) {
        area.innerHTML = `<div class="notice">${esc(SQL_MISSING)}</div>`;
        return;
      }
      const rows = (data || []).filter(r => !['cancelled', 'draft'].includes(r.status));
      const monthTotal = rows
        .filter(r => String(r.created_at || '').slice(0, 7) === thisMonth())
        .reduce((s, r) => s + Number(r.selling_price || 0), 0);
      area.innerHTML = kpiCards([
        ['My bookings', String(rows.length)],
        ['This month selling', fmtPKR(monthTotal)],
        ['Pending bookings', String(rows.filter(r => r.status === 'pending').length)]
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
    document.querySelector('#print-sheet')?.remove();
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
    if (id === 'whatsapp') return whatsappWorkspace();
    if (id === 'assistant') return assistantWorkspace();
    if (id === 'users') return usersWorkspace();

    // CEO-only placeholder (inventory).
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
    const { data, error } = isSales()
      ? await db.from('skyora_parties_sales')
          .select('id, display_name, phone').order('display_name').limit(500)
      : await db.from('skyora_parties')
          .select('id, display_name, is_customer, is_supplier, is_active, phone')
          .order('display_name').limit(500);
    if (isSales() && data) data.forEach(x => { x.is_customer = true; x.is_supplier = false; x.is_active = true; });
    partyList = error ? [] : (data || []);
    partyMap = new Map(partyList.map(p => [p.id, p.display_name]));
    return { list: partyList, error };
  }

  const partyOptions = (filterFn, placeholder) =>
    `<option value="">${esc(placeholder)}</option>` +
    partyList.filter(p => p.is_active !== false).filter(filterFn).map(p =>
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
      ...(isCeo() ? [['pl', 'Profit & Loss'], ['bs', 'Balance Sheet']] : []),
      ['recon', 'Bank/Cash Reconciliation'],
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
        <div class="toolbar no-print">
          <button class="secondary" id="fin-print" type="button">🖨 Print current report</button>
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
      if (id === 'recon') return reconciliationView();
      if (id === 'coa') return coaView();
      if (id === 'ceoprofit') return ceoProfitView();
    };
    document.querySelectorAll('[data-fin]').forEach(b => {
      b.onclick = () => open(b.dataset.fin);
    });
    document.querySelector('#fin-print').onclick = () => {
      const body = document.querySelector('#module-data');
      const heading = body?.querySelector('h3')?.textContent || 'Finance Report';
      printReport(heading, body ? body.innerHTML : '');
    };
    loadJournal();
  }

  async function loadJournal() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading journal…</p>';
    const entriesRes = await db.from('skyora_journal_entries').select('*')
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false }).limit(200);
    if (entriesRes.error) return finError(area, entriesRes.error);
    const entryIds = (entriesRes.data || []).map(e => e.id);
    const linesRes = entryIds.length
      ? await db.from('skyora_journal_lines').select('*').in('entry_id', entryIds).limit(2000)
      : { data: [], error: null };
    if (linesRes.error) return finError(area, linesRes.error);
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
    area.innerHTML = `<h3>Journal Entries (latest ${entries.length})</h3>
      <div class="toolbar"><button class="secondary" id="journal-csv">Export CSV</button></div>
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
    area.querySelector('#journal-csv').onclick = () => downloadCsv(
      'skyora-journal.csv',
      ['Date', 'Reference', 'Description', 'Account code', 'Account name', 'Debit', 'Credit'],
      entries.flatMap(e => (linesByEntry.get(e.id) || []).map(l =>
        [e.entry_date, e.reference || '', e.description || '', l.account_code, l.account_name || '', l.debit, l.credit])));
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
        (Math.round(d * 100) === Math.round(c * 100) && d > 0 ? ' · Balanced ✓' : ' · Debit = credit lazmi hai');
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
      const badLine = [...area.querySelectorAll('.journal-line')].some(row =>
        Number(row.querySelector('[name=debit]').value || 0) > 0 &&
        Number(row.querySelector('[name=credit]').value || 0) > 0);
      if (badLine) { setStatus('Har line mein sirf debit ya sirf credit hona chahiye, dono nahi.', true); return; }
      if (d <= 0 || Math.round(d * 100) !== Math.round(c * 100)) {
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
      body.innerHTML = rows.length ? `<div class="toolbar"><button class="secondary" id="ledger-csv">Export CSV</button></div>
        <div class="table-wrap"><table>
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
      const csvBtn = body.querySelector('#ledger-csv');
      if (csvBtn) csvBtn.onclick = () => downloadCsv(
        (isCustomer ? 'customer' : 'supplier') + '-ledger.csv',
        ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
        rows.map(r => [r.entry_date, r.reference || '', r.description || '', r.debit, r.credit, r.running]));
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

    const { data, error } = isSales()
      ? await db.from('skyora_parties_sales').select('*').order('display_name').limit(500)
      : await db.from('skyora_parties').select('*').order('display_name').limit(500);
    if (isSales() && data) data.forEach(x => { x.is_customer = true; x.is_supplier = false; x.is_active = true; });

    if (error) {
      area.innerHTML = `<div class="notice error">Could not load parties: ${esc(error.message)}</div>`;
      return;
    }

    if (!data?.length) {
      area.innerHTML = '<div class="empty-state">No customers or suppliers yet. Select “Add party” to create one.</div>';
      return;
    }

    // Sales sirf customers dekhe; suppliers CEO/accounts ke paas.
    if (isSales()) data.splice(0, data.length, ...data.filter(p => p.is_customer));
    const canToggle = !isSales();
    area.innerHTML = searchBar('party-search', 'Search name, code, phone, city…') + `
      <div class="table-wrap" id="party-table">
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
                ${canToggle ? `<td class="row-actions">
                  <button class="secondary" data-party-edit="${esc(p.id)}">Edit</button>
                  <button class="secondary" data-party-toggle="${esc(p.id)}" data-active="${p.is_active}">
                    ${p.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                  ${isCeo() ? `<button class="secondary danger" data-party-delete="${esc(p.id)}">Delete</button>` : ''}
                </td>` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    bindSearch('party-search', area.querySelector('#party-table'));
    area.querySelectorAll('[data-party-edit]').forEach(btn => {
      btn.onclick = () => partyForm(data.find(x => String(x.id) === btn.dataset.partyEdit));
    });
    area.querySelectorAll('[data-party-delete]').forEach(btn => {
      btn.onclick = async () => {
        const party = data.find(x => String(x.id) === btn.dataset.partyDelete);
        if (!confirm(`Delete party "${party?.display_name || ''}"? Booking/payment linked ho to delete nahi hoga.`)) return;
        const { error } = await db.from('skyora_parties').delete().eq('id', btn.dataset.partyDelete);
        if (error) { setStatus(error.message, true); return; }
        setStatus('Party deleted.'); loadParties();
      };
    });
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

  function partyForm(existing = null) {
    const area = document.querySelector('#party-form');

    area.innerHTML = `
      <form id="party-entry" class="record-form">
        <h3>${existing ? 'Edit' : 'Add'} customer / supplier</h3>
        <div class="form-grid">
          <label>Party code<input name="party_code" value="${esc(existing?.party_code || '')}" required maxlength="40" placeholder="PTY-001"></label>
          <label>Display name<input name="display_name" value="${esc(existing?.display_name || '')}" required maxlength="180" placeholder="Customer or supplier name"></label>
          <label>Legal name<input name="legal_name" value="${esc(existing?.legal_name || '')}" maxlength="180"></label>
          <label>Party type
            <select name="party_kind">
              <option value="individual" ${existing?.party_kind !== 'company' ? 'selected' : ''}>Individual</option>
              <option value="company" ${existing?.party_kind === 'company' ? 'selected' : ''}>Company</option>
            </select>
          </label>
          <label>Phone<input name="phone" value="${esc(existing?.phone || '')}" maxlength="40"></label>
          <label>Email<input name="email" value="${esc(existing?.email || '')}" type="email" maxlength="180"></label>
          <label>Tax number<input name="tax_number" value="${esc(existing?.tax_number || '')}" maxlength="80"></label>
          <label>Country code<input name="country_code" value="${esc(existing?.country_code || 'PK')}" maxlength="2"></label>
          <label>City<input name="city" value="${esc(existing?.city || '')}" maxlength="100"></label>
        </div>
        <label>Address<textarea name="address" rows="2">${esc(existing?.address || '')}</textarea></label>
        <label>Notes<textarea name="notes" rows="2">${esc(existing?.notes || '')}</textarea></label>
        <div class="form-grid">
          <label><input type="checkbox" name="is_customer" ${!existing || existing.is_customer ? 'checked' : ''} ${isSales() ? 'checked disabled' : ''}> Customer</label>
          ${isSales() ? '' : `<label><input type="checkbox" name="is_supplier" ${existing?.is_supplier ? 'checked' : ''}> Supplier</label>`}
        </div>
        <div class="form-actions">
          <button class="primary" type="submit">${existing ? 'Update party' : 'Save party'}</button>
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
      const isCustomer = isSales() ? true : f.get('is_customer') === 'on';
      const isSupplier = isSales() ? false : f.get('is_supplier') === 'on';
      const status = document.querySelector('#party-status');

      if (!isCustomer && !isSupplier) {
        status.textContent = 'Select Customer, Supplier, or both.';
        return;
      }
      if (!String(f.get('party_code')).trim() || !String(f.get('display_name')).trim()) {
        status.textContent = 'Party code aur naam lazmi hai.';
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
        notes: String(f.get('notes') || '').trim() || null
      };
      if (!existing) payload.created_by = currentUser.id;

      status.textContent = 'Saving…';

      const { error } = existing
        ? await db.from('skyora_parties').update(payload).eq('id', existing.id)
        : await db.from('skyora_parties').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      setStatus(existing ? 'Party updated.' : 'Party saved.');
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
            <select name="currency"><option>PKR</option></select>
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
      const maskedDigits = [payload.account_number_masked, payload.iban_masked]
        .filter(Boolean).some(v => v.replace(/\D/g, '').length > 6);
      if (maskedDigits) { status.textContent = 'Sirf masked number likhein (aakhri 4 digits), poora account/IBAN nahi.'; return; }
      if (!payload.account_code || !payload.account_name) { status.textContent = 'Code aur naam lazmi hai.'; return; }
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
    // Supplier cost CEO/accounts (payable ke liye); margin sirf CEO.
    const cols = isSales() ? baseCols : baseCols + ', supplier_cost' + (isCeo() ? ', margin' : '');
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
    const toolbar = `<div class="toolbar">
        <input id="booking-search" type="search" placeholder="Search ref, customer, passenger, route, status…">
        <button class="secondary" id="booking-csv" type="button">Export CSV</button>
      </div>`;
    if (!bookingCache.length) {
      area.innerHTML = toolbar + '<div class="empty-state">No bookings yet for this filter. Use “Add booking” to create one.</div>';
      return;
    }

    area.innerHTML = toolbar + `
      <div class="table-wrap" id="booking-table">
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
                <td class="row-actions">
                  <button class="secondary" data-invoice="${i}">Invoice</button>
                  ${!isSales() ? `<button class="secondary" data-booking-edit="${i}">Edit</button>` : ''}
                  ${!isSales() && b.status !== 'cancelled' ? `<button class="secondary" data-booking-cancel="${i}">Cancel</button>` : ''}
                  ${isCeo() ? `<button class="secondary danger" data-booking-delete="${i}">Delete</button>` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    bindSearch('booking-search', area.querySelector('#booking-table'));
    const csvBtn = area.querySelector('#booking-csv');
    if (csvBtn) csvBtn.onclick = () => downloadCsv('skyora-bookings.csv',
      ['Ref', 'Service', 'Customer', ...(isSales() ? [] : ['Supplier']), 'Passenger', 'Route/Package', 'PNR', 'Travel date', 'Return date', 'Status', 'Selling price',
       ...(isCeo() ? ['Supplier cost', 'Margin'] : [])],
      bookingCache.map(b => [b.booking_ref, serviceLabel(b.service_type),
        partyMap.get(b.customer_id) || '', ...(isSales() ? [] : [partyMap.get(b.supplier_id) || '']),
        b.passenger_name || '', b.route_or_package || '', b.pnr_or_reference || '',
        b.travel_date || '', b.return_date || '', b.status, b.selling_price,
        ...(isCeo() ? [b.supplier_cost ?? '', b.margin ?? ''] : [])]));
    area.querySelectorAll('[data-invoice]').forEach(btn => {
      btn.onclick = () => openInvoice(bookingCache[Number(btn.dataset.invoice)]);
    });
    area.querySelectorAll('[data-booking-edit]').forEach(btn => {
      btn.onclick = () => bookingEditForm(bookingCache[Number(btn.dataset.bookingEdit)]);
    });
    area.querySelectorAll('[data-booking-cancel]').forEach(btn => {
      btn.onclick = async () => {
        const b = bookingCache[Number(btn.dataset.bookingCancel)];
        if (!confirm(`Booking ${b.booking_ref || ''} cancel karein? Journal entry bhi hat jayegi.`)) return;
        const { error } = await db.from('skyora_bookings')
          .update({ status: 'cancelled' }).eq('id', b.id);
        if (error) { setStatus(error.message, true); return; }
        setStatus('Booking cancelled.'); loadBookings();
      };
    });
    area.querySelectorAll('[data-booking-delete]').forEach(btn => {
      btn.onclick = async () => {
        const b = bookingCache[Number(btn.dataset.bookingDelete)];
        if (!confirm(`Booking ${b.booking_ref || ''} hamesha ke liye delete karein? Payment/invoice linked ho to delete nahi hoga.`)) return;
        const { error } = await db.from('skyora_bookings').delete().eq('id', b.id);
        if (error) { setStatus(error.message, true); return; }
        setStatus('Booking deleted.'); loadBookings();
      };
    });
  }

  // Edit booking: CEO/accounts only (RLS bhi yehi kehta hai; sales ko direct
  // update access nahi). Supplier cost CEO/accounts, margin sirf CEO ko dikhta.
  function bookingEditForm(b) {
    if (!b || isSales()) return;
    const area = document.querySelector('#booking-form');
    area.innerHTML = `
      <form id="booking-edit" class="record-form">
        <h3>Edit booking ${esc(b.booking_ref || '')}</h3>
        <div class="form-grid">
          <label>Customer<select name="customer_id" required>${partyOptions(x => x.is_customer, '— Select customer —')}</select></label>
          <label>Supplier<select name="supplier_id">${partyOptions(x => x.is_supplier, '— Select supplier —')}</select></label>
          <label>Status<select name="status">
            ${BOOKING_STATUSES.map(s =>
              `<option value="${esc(s)}" ${b.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
          </select></label>
          <label>Passenger name<input name="passenger_name" maxlength="180" value="${esc(b.passenger_name || '')}"></label>
          <label>Route / Package<input name="route_or_package" maxlength="240" value="${esc(b.route_or_package || '')}"></label>
          <label>PNR / Reference<input name="pnr_or_reference" maxlength="80" value="${esc(b.pnr_or_reference || '')}"></label>
          <label>Travel date<input name="travel_date" type="date" value="${esc(b.travel_date || '')}"></label>
          <label>Return date<input name="return_date" type="date" value="${esc(b.return_date || '')}"></label>
          <label>Selling price (PKR)<input name="selling_price" type="number" min="0" step="0.01" value="${esc(b.selling_price ?? 0)}" required></label>
          <label>Supplier cost (PKR)<input name="supplier_cost" type="number" min="0" step="0.01" value="${esc(b.supplier_cost ?? '')}" placeholder="Khali = cost abhi nahi"></label>
        </div>
        <label>Notes<textarea name="notes" rows="2" maxlength="2000">${esc(b.notes || '')}</textarea></label>
        <div class="form-actions">
          <button class="primary" type="submit">Update booking</button>
          <button class="secondary" type="button" id="cancel-booking-edit">Cancel</button>
        </div>
        <p id="booking-edit-status"></p>
      </form>`;
    area.querySelector('[name=customer_id]').value = b.customer_id ?? '';
    area.querySelector('[name=supplier_id]').value = b.supplier_id ?? '';
    area.scrollIntoView({ behavior: 'smooth' });
    document.querySelector('#cancel-booking-edit').onclick = () => { area.innerHTML = ''; };
    document.querySelector('#booking-edit').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = document.querySelector('#booking-edit-status');
      const costRaw = String(f.get('supplier_cost') || '').trim();
      const sell = Number(f.get('selling_price') || 0);
      if (!(sell > 0)) { status.textContent = 'Selling price 0 se zyada hona chahiye.'; return; }
      if (costRaw !== '' && Number(costRaw) > 0 && !f.get('supplier_id')) { status.textContent = 'Supplier cost hai to supplier select karein.'; return; }
      if (f.get('travel_date') && f.get('return_date') && f.get('return_date') < f.get('travel_date')) { status.textContent = 'Return date travel date se pehle nahi ho sakti.'; return; }
      status.textContent = 'Saving…';
      const { error } = await db.from('skyora_bookings').update({
        customer_id: Number(f.get('customer_id')) || null,
        supplier_id: Number(f.get('supplier_id')) || null,
        status: String(f.get('status')),
        passenger_name: String(f.get('passenger_name') || '').trim() || null,
        route_or_package: String(f.get('route_or_package') || '').trim() || null,
        pnr_or_reference: String(f.get('pnr_or_reference') || '').trim() || null,
        travel_date: f.get('travel_date') || null,
        return_date: f.get('return_date') || null,
        selling_price: sell,
        supplier_cost: costRaw === '' ? null : Number(costRaw),
        notes: String(f.get('notes') || '').trim() || null
      }).eq('id', b.id);
      if (error) { status.textContent = error.message; return; }
      area.innerHTML = '';
      setStatus('Booking updated. Journal entry bhi update ho gayi.');
      loadBookings();
    };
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
            <select name="customer_id" required>${partyOptions(p => p.is_customer, '— Select customer —')}</select>
          </label>
          ${isSales() ? '' : `<label>Supplier
            <select name="supplier_id">${partyOptions(p => p.is_supplier, '— Select supplier —')}</select>
          </label>`}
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
          <label>Selling price (PKR)<input name="selling_price" type="number" min="0.01" step="0.01" required></label>
          ${showCost ? '<label>Supplier cost (PKR)<input name="supplier_cost" type="number" min="0" step="0.01" placeholder="Khali = cost abhi nahi"></label>' : ''}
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
      if (!(Number(f.get('selling_price') || 0) > 0)) { status.textContent = 'Selling price 0 se zyada hona chahiye.'; return; }
      if (showCost && Number(f.get('supplier_cost') || 0) > 0 && !f.get('supplier_id')) { status.textContent = 'Supplier cost hai to supplier select karein.'; return; }
      if (f.get('travel_date') && f.get('return_date') && f.get('return_date') < f.get('travel_date')) { status.textContent = 'Return date travel date se pehle nahi ho sakti.'; return; }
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
        p_supplier_cost: showCost && String(f.get('supplier_cost') || '').trim() !== '' ? Number(f.get('supplier_cost')) : null,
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

  // ---- Professional print (A4) -------------------------------------------
  function printReport(title, bodyHtml) {
    showPrintSheet(`
      <div class="print-doc">
        <div class="invoice-head">
          <div>
            <div class="invoice-brand">SKYORA GLOBAL</div>
            <div class="invoice-sub">Travel &amp; Tourism — Travel Smart with SKYORA</div>
            <div class="invoice-sub">Islamabad, Pakistan</div>
          </div>
          <div class="invoice-meta">
            <b>${esc(title.toUpperCase())}</b>
            <span>Date: ${esc(fmtDate(today()))}</span>
            <span>Currency: PKR</span>
          </div>
        </div>
        <div class="print-body">${bodyHtml}</div>
        <div class="print-sign">
          <div><span>Prepared by</span><b>Accounts Department</b></div>
          <div><span>Authorised signature</span><b>___________________</b></div>
        </div>
        <p class="print-footer">Skyora Global Travel &amp; Tourism · Computer-generated document · Page setup: A4</p>
      </div>`);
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
    // Server RPC: ek booking = ek invoice, number + amount server se.
    // Fake number kabhi print nahi hoga.
    const { data: invData, error: invError } = await db
      .rpc('get_or_create_invoice', { p_booking_id: booking.id });
    const invRow = Array.isArray(invData) ? invData[0] : invData;
    if (invError || !invRow?.invoice_no) {
      setStatus('Invoice nahi ban saka: ' + (invError?.message || 'Phase 4 SQL run karein.'), true);
      return;
    }
    invoiceNo = invRow.invoice_no;
    invoiceDate = invRow.invoice_date || invoiceDate;

    // Paid = booking receipts (invoice_id linked ho ya na ho, dono count).
    let paid = null;
    try {
      const { data, error } = await db
        .from('skyora_invoice_balances')
        .select('paid_total, booking_paid_total, total, balance')
        .eq('booking_id', booking.id)
        .limit(1);
      if (!error && data?.length) {
        paid = Math.max(Number(data[0].paid_total || 0),
                        Number(data[0].booking_paid_total || 0));
      }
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
            <span>Date: ${esc(fmtDate(invoiceDate))}</span>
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
              <td>${esc(fmtDate(booking.travel_date))}${booking.return_date ? ' → ' + esc(fmtDate(booking.return_date)) : ''}</td>
              <td>${esc(fmtPKR(total))}</td>
            </tr></tbody>
          </table>
        </div>
        <div class="invoice-totals">
          <div><span>Total</span><b>${esc(fmtPKR(total))}</b></div>
          <div><span>Paid</span><b>${paid === null ? '—' : esc(fmtPKR(paid))}</b></div>
          <div class="invoice-balance"><span>Balance</span><b>${paid === null ? '—' : esc(fmtPKR(total - paid))}</b></div>
        </div>
        <p class="amount-words"><small>AMOUNT IN WORDS</small><b>${esc(amountInWords(total))}</b></p>
        <p class="muted">Thank you for travelling with Skyora Global. Rates are subject to availability and change until ticket/package is issued. Please quote invoice number with payment.</p>
        <div class="print-sign">
          <div><span>Received by</span><b>___________________</b></div>
          <div><span>For Skyora Global</span><b>Authorised signature</b></div>
        </div>
        <p class="print-footer">Skyora Global Travel &amp; Tourism · Islamabad, Pakistan · Travel Smart with SKYORA</p>
        ${saveNote ? `<p class="error no-print">${esc(saveNote)}</p>` : ''}
      </div>`);
    setStatus('Invoice ready.');
  }

  // ---- Payments & Expenses (CEO / accounts) ------------------------------
  const PAYMENT_TYPES = [
    ['customer_receipt', 'Customer receipt (paisa aaya)'],
    ['supplier_payment', 'Supplier payment (paisa gaya)'],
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

    const accounts = accountsRes.error ? [] : (accountsRes.data || []).filter(a => a.is_active !== false);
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
      const pType = String(f.get('payment_type'));
      if (['customer_receipt', 'supplier_payment'].includes(pType) && !f.get('booking_id')) {
        status.textContent = 'Customer receipt / supplier payment ke liye booking select karein, warna lena/dena match nahi hoga.'; return;
      }
      if (!f.get('financial_account_id')) {
        status.textContent = 'Financial account (cash/bank) select karein, warna cash/bank balance aur reconciliation ghalat hogi.'; return;
      }
      status.textContent = 'Saving…';
      // Invoice link: customer receipt ko booking ki invoice se jodein.
      let invoiceId = null;
      if (pType === 'customer_receipt' && f.get('booking_id')) {
        const inv = await db.from('skyora_invoices').select('id')
          .eq('booking_id', f.get('booking_id')).neq('status', 'cancelled').limit(1);
        invoiceId = inv.data?.[0]?.id || null;
      }
      const chosenAccount = accounts.find(a => a.id === f.get('financial_account_id'));
      const { error } = await db.from('skyora_payments').insert({
        invoice_id: invoiceId,
        booking_id: f.get('booking_id') || null,
        party_id: Number(f.get('party_id')) || null,
        payment_type: String(f.get('payment_type')),
        amount,
        payment_date: f.get('payment_date') || today(),
        method: chosenAccount ? (chosenAccount.account_kind === 'bank' ? 'bank' : 'cash') : String(f.get('method') || 'cash'),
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

      if (!f.get('financial_account_id')) { status.textContent = 'Financial account (cash/bank) select karein.'; return; }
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
    area.innerHTML = `<div class="toolbar">
        <input id="payment-search" type="search" placeholder="Search type, party, amount, reference…">
        <button class="secondary" id="payment-csv" type="button">Export CSV</button>
      </div>
      <div class="table-wrap" id="payment-table"><table>
        <thead><tr><th>Date</th><th>Type</th><th>Party</th><th>Amount</th><th>Method</th><th>Reference</th><th>Notes</th>${isCeo() ? '<th>Action</th>' : ''}</tr></thead>
        <tbody>
          ${data.map(p => `<tr>
            <td>${esc(p.payment_date || '—')}</td>
            <td>${esc(typeLabel(p.payment_type))}</td>
            <td>${esc(partyMap.get(p.party_id) || '—')}</td>
            <td>${esc(fmtPKR(p.amount))}</td>
            <td>${esc(p.method || '—')}</td>
            <td>${esc(p.reference || '—')}</td>
            <td>${esc(p.notes || '—')}</td>
            ${isCeo() ? `<td><button class="secondary danger" data-payment-delete="${esc(p.id)}">Delete</button></td>` : ''}
          </tr>`).join('')}
        </tbody>
      </table></div>`;
    bindSearch('payment-search', area.querySelector('#payment-table'));
    area.querySelector('#payment-csv').onclick = () => downloadCsv('skyora-payments.csv',
      ['Date', 'Type', 'Party', 'Amount', 'Method', 'Reference', 'Notes'],
      data.map(p => [p.payment_date, typeLabel(p.payment_type), partyMap.get(p.party_id) || '',
        p.amount, p.method, p.reference || '', p.notes || '']));
    area.querySelectorAll('[data-payment-delete]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Ye payment delete karein? Journal entry bhi hat jayegi.')) return;
        const { error } = await db.from('skyora_payments').delete().eq('id', btn.dataset.paymentDelete);
        if (error) { setStatus(error.message, true); return; }
        setStatus('Payment deleted.'); loadPayments();
      };
    });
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

    area.innerHTML = searchBar('employee-search', 'Search code, name, title, phone…') + `
      <div class="table-wrap" id="employee-table"><table>
        <thead><tr><th>Code</th><th>Name</th><th>Role / Title</th><th>Phone</th><th>Monthly salary</th><th>Join date</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${employeeCache.map(e => `<tr>
            <td>${esc(empCode(e))}</td>
            <td>${esc(empName(e))}</td>
            <td>${esc(empTitle(e))}</td>
            <td>${esc(e.phone || '—')}</td>
            <td>${esc(fmtPKR(empSalary(e)))}</td>
            <td>${esc(empJoin(e))}</td>
            <td><span class="status-pill">${esc(e.status || (e.is_active === false ? 'inactive' : 'active'))}</span></td>
            <td class="row-actions"><button class="secondary" data-employee-edit="${esc(e.id)}">Edit</button>
            ${isCeo() ? `<button class="secondary danger" data-employee-delete="${esc(e.id)}">Delete</button>` : ''}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
    bindSearch('employee-search', area.querySelector('#employee-table'));
    area.querySelectorAll('[data-employee-edit]').forEach(btn => {
      btn.onclick = () => employeeForm(employeeCache.find(x => String(x.id) === btn.dataset.employeeEdit));
    });
    area.querySelectorAll('[data-employee-delete]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Ye employee delete karein? Payroll linked ho to delete nahi hoga.')) return;
        const { error } = await db.from('skyora_employees').delete().eq('id', btn.dataset.employeeDelete);
        if (error) { setStatus(error.message, true); return; }
        setStatus('Employee deleted.'); loadEmployees();
      };
    });
  }

  function employeeForm(existing = null) {
    const area = document.querySelector('#employee-form');
    area.innerHTML = `
      <form id="employee-entry" class="record-form">
        <h3>${existing ? 'Edit' : 'Add'} employee</h3>
        <div class="form-grid">
          <label>Employee code<input name="employee_code" value="${esc(existing?.employee_code || '')}" required maxlength="40" placeholder="EMP-001"></label>
          <label>Full name<input name="full_name" value="${esc(existing?.full_name || '')}" required maxlength="180"></label>
          <label>Role / Title<input name="job_title" value="${esc(existing?.role_title || '')}" maxlength="120" placeholder="e.g. Sales Executive"></label>
          <label>Phone<input name="phone" value="${esc(existing?.phone || '')}" maxlength="40"></label>
          <label>Monthly salary (PKR)<input name="monthly_salary" type="number" min="0" step="0.01" value="${esc(existing?.monthly_salary ?? 0)}" required></label>
          <label>Join date<input name="join_date" type="date" value="${esc(existing?.join_date || today())}"></label>
          <label>Status
            <select name="status"><option value="active" ${existing?.status !== 'inactive' ? 'selected' : ''}>active</option><option value="inactive" ${existing?.status === 'inactive' ? 'selected' : ''}>inactive</option></select>
          </label>
        </div>
        <div class="form-actions">
          <button class="primary" type="submit">${existing ? 'Update' : 'Save'} employee</button>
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

      if (!String(f.get('employee_code')).trim() || !String(f.get('full_name')).trim()) {
        status.textContent = 'Code aur naam lazmi hai.'; return;
      }
      const payload = {
        employee_code: String(f.get('employee_code')).trim(),
        full_name: String(f.get('full_name')).trim(),
        role_title: String(f.get('job_title') || '').trim() || null,
        phone: String(f.get('phone') || '').trim() || null,
        monthly_salary: Number(f.get('monthly_salary') || 0),
        join_date: f.get('join_date') || null,
        status: String(f.get('status') || 'active')
      };
      const { error } = existing
        ? await db.from('skyora_employees').update(payload).eq('id', existing.id)
        : await db.from('skyora_employees').insert({ ...payload, created_by: currentUser.id });

      if (error) {
        status.textContent = looksLikeMissingSql(error)
          ? SQL_MISSING + ' Employee save nahi hua.' : error.message;
        return;
      }
      area.innerHTML = '';
      setStatus(existing ? 'Employee updated.' : 'Employee saved.');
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
      <div class="form-grid">
        <label>Paid date (khali = abhi paid nahi)<input id="payroll-paid-date" type="date"></label>
        <label>Method<select id="payroll-method"><option>cash</option><option>bank</option><option>online</option><option>other</option></select></label>
        <label>Financial account<select id="payroll-account"><option value="">— Select cash/bank —</option></select></label>
      </div>
      <div class="form-actions">
        <button class="primary" type="button" id="save-payroll">Save payroll run</button>
      </div>
      <p id="payroll-status"></p>`;

    db.from('skyora_financial_accounts').select('id, account_name, account_kind, is_active')
      .order('account_code').then(({ data }) => {
        const sel = area.querySelector('#payroll-account');
        if (sel) sel.innerHTML = '<option value="">— Select cash/bank —</option>' +
          (data || []).filter(a => a.is_active !== false).map(a =>
            `<option value="${esc(a.id)}">${esc(a.account_name)} (${esc(a.account_kind)})</option>`).join('');
      });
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
      if (items.some(x => x.basic_salary + x.allowances - x.deductions < 0)) {
        status.textContent = 'Kisi employee ka net pay negative hai — deductions check karein.'; return;
      }
      const paidDate = document.querySelector('#payroll-paid-date')?.value || null;
      const payAccount = document.querySelector('#payroll-account')?.value || null;
      if (paidDate && !payAccount) { status.textContent = 'Paid date hai to cash/bank account select karein.'; return; }

      const { data: run, error: runError } = await db
        .from('skyora_payroll_runs')
        .insert({
          payroll_month: month + '-01',
          status: paidDate ? 'paid' : 'draft',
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
        .insert(items.map(x => ({ ...x, run_id: run.id, created_by: currentUser.id,
          paid_date: paidDate,
          method: paidDate ? document.querySelector('#payroll-method').value : null,
          financial_account_id: paidDate ? payAccount : null })));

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

    const [{ data, error }, runsRes] = await Promise.all([
      db.from('skyora_payroll_items').select('*').order('created_at', { ascending: false }).limit(200),
      db.from('skyora_payroll_runs').select('id, payroll_month, status').limit(200)
    ]);
    const runMap = new Map((runsRes.data || []).map(r => [r.id, r]));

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
        <thead><tr><th>Employee</th><th>Month</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net</th><th>Paid</th><th>Payslip</th></tr></thead>
        <tbody>
          ${payrollItemCache.map((x, i) => `<tr>
            <td>${esc(nameOf(x.employee_id))}</td>
            <td>${esc(String(runMap.get(x.run_id)?.payroll_month || '').slice(0, 7) || '—')}</td>
            <td>${esc(fmtPKR(basic(x)))}</td>
            <td>${esc(fmtPKR(x.allowances))}</td>
            <td>${esc(fmtPKR(x.deductions))}</td>
            <td><b>${esc(fmtPKR(net(x)))}</b></td>
            <td>${x.paid_date ? esc(x.paid_date) : 'Not paid'}</td>
            <td><button class="secondary" data-payslip="${i}">Payslip</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;

    area.querySelectorAll('[data-payslip]').forEach(btn => {
      btn.onclick = () => {
        const x = payrollItemCache[Number(btn.dataset.payslip)];
        openPayslip({
          name: nameOf(x.employee_id),
          month: String(runMap.get(x.run_id)?.payroll_month || '').slice(0, 7) || '—',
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
            <span>Month: ${esc(fmtMonth(p.month))}</span>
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
        <p class="amount-words"><small>NET PAY IN WORDS</small><b>${esc(amountInWords(p.net))}</b></p>
        <div class="print-sign">
          <div><span>Employee signature</span><b>___________________</b></div>
          <div><span>For Skyora Global</span><b>Authorised signature</b></div>
        </div>
        <p class="print-footer">Skyora Global Travel &amp; Tourism · Confidential payslip</p>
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
      <div class="toolbar"><span class="muted">Month: ${esc(fmtMonth(month))}</span>
        <button class="secondary" id="report-csv" type="button">Export CSV</button>
        <button class="secondary" id="report-print" type="button">🖨 Print report</button></div>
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
    area.querySelector('#report-print').onclick = () =>
      printReport('Monthly Service Report — ' + fmtMonth(month),
        area.querySelector('.table-wrap')?.outerHTML || '');
    area.querySelector('#report-csv').onclick = () => downloadCsv(
      `skyora-monthly-report-${month}.csv`,
      ['Service', 'Bookings', 'Sales', ...(isCeo() ? ['Supplier cost', 'Margin', 'Receipts'] : [])],
      SERVICE_TYPES.map(([v, label]) => {
        const r = get(v);
        return [label, r.bookings_count, r.sales_total,
          ...(isCeo() ? [r.cost_total, r.margin_total, r.receipts_total] : [])];
      }));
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


  // ---- WhatsApp click-to-chat (free, no API) ------------------------------
  // wa.me link khulta hai, message pehle se likha hota hai, bhejna user khud
  // WhatsApp mein dabata hai. Koi paid API / number nahi chahiye.
  async function whatsappWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">WHATSAPP</span>
            <h2>WhatsApp Service</h2>
            <p class="muted">Free click-to-chat — customer select karein, message ready milega,
            WhatsApp khul jayega aur bhejna aap khud dabayenge. Koi paid API nahi.</p>
          </div>
        </div>
        <div id="wa-area"><p class="muted">Loading customers…</p></div>
      </section>`;
    await fetchParties();
    if (activeModule !== 'whatsapp') return;
    const customers = partyList.filter(x => x.is_customer);
    const source = isSales() ? 'skyora_bookings_sales' : 'skyora_bookings';
    const { data: bookings } = await db.from(source)
      .select('id, booking_ref, service_type, customer_id, passenger_name, route_or_package, travel_date, status, selling_price')
      .order('created_at', { ascending: false }).limit(100);
    if (activeModule !== 'whatsapp') return;
    const area = document.querySelector('#wa-area');
    const bookingRows = bookings || [];
    area.innerHTML = `
      <form id="wa-form" class="record-form">
        <div class="form-grid">
          <label>Customer<select name="customer_id" required>
            <option value="">— Select customer —</option>
            ${customers.map(c => `<option value="${esc(c.id)}">${esc(c.display_name)}${c.phone ? ' — ' + esc(c.phone) : ' (phone nahi)'}</option>`).join('')}
          </select></label>
          <label>Booking (optional)<select name="booking_id">
            <option value="">— General message —</option>
            ${bookingRows.map(b => `<option value="${esc(b.id)}">${esc(b.booking_ref || 'Booking')} — ${esc(b.passenger_name || '')} (${esc(serviceLabel(b.service_type))})</option>`).join('')}
          </select></label>
          <label>Template<select name="template">
            <option value="booking">Booking confirmation</option>
            <option value="invoice">Invoice / payment reminder</option>
            <option value="general">General salaam</option>
          </select></label>
        </div>
        <label>Message<textarea name="message" rows="6"></textarea></label>
        <div class="form-actions">
          <button class="secondary" type="button" id="wa-refresh">Message dobara banayein</button>
          <a class="primary wa-send" id="wa-send" href="#" target="_blank" rel="noopener">WhatsApp par bhejein</a>
        </div>
        <p id="wa-status" class="muted"></p>
      </form>`;
    const form = area.querySelector('#wa-form');
    const buildMessage = () => {
      const f = new FormData(form);
      const customer = customers.find(c => String(c.id) === String(f.get('customer_id')));
      const booking = bookingRows.find(b => String(b.id) === String(f.get('booking_id')));
      const name = customer?.display_name || 'Customer';
      const tpl = String(f.get('template'));
      let msg;
      if (tpl === 'invoice' && booking) {
        msg = `Assalam-o-Alaikum ${name},\n\nSkyora Global se aapki booking ${booking.booking_ref || ''} (${serviceLabel(booking.service_type)}) ka total ${fmtPKR(booking.selling_price)} hai.\nMeherbani karke payment confirm kar dein, taake hum aapka kaam aage barha saken.\n\nShukriya,\nSkyora Global Travel & Tourism`;
      } else if (tpl === 'booking' && booking) {
        msg = `Assalam-o-Alaikum ${name},\n\nAapki booking ki tafseel ye hai (status: ${booking.status || 'pending'}):\nRef: ${booking.booking_ref || '—'}\nService: ${serviceLabel(booking.service_type)}\nPassenger: ${booking.passenger_name || '—'}${booking.route_or_package ? `\nRoute/Package: ${booking.route_or_package}` : ''}${booking.travel_date ? `\nTravel date: ${booking.travel_date}` : ''}\nTotal: ${fmtPKR(booking.selling_price)}\n\nKoi sawal ho to yahin message kar dein.\nSkyora Global Travel & Tourism`;
      } else {
        msg = `Assalam-o-Alaikum ${name},\n\nSkyora Global Travel & Tourism se rabta karne ka shukriya. Tickets, Umrah, tours ya visa ke liye hum hazir hain — bataein hum aapki kya khidmat kar sakte hain?`;
      }
      form.querySelector('[name=message]').value = msg;
      updateLink();
    };
    const updateLink = () => {
      const f = new FormData(form);
      const customer = customers.find(c => String(c.id) === String(f.get('customer_id')));
      const link = waLink(customer?.phone, form.querySelector('[name=message]').value);
      const send = area.querySelector('#wa-send');
      const status = area.querySelector('#wa-status');
      if (link) {
        send.href = link;
        send.classList.remove('disabled');
        status.textContent = `Number: +${waNumber(customer.phone)}`;
      } else {
        send.removeAttribute('href');
        send.classList.add('disabled');
        status.textContent = customer
          ? 'Is customer ka phone number save nahi hai — Customers & Suppliers mein edit karke phone add karein.'
          : 'Pehle customer select karein.';
      }
    };
    form.addEventListener('change', ev => {
      if (ev.target.name === 'customer_id') {
        const cid = ev.target.value;
        const sel = form.querySelector('[name=booking_id]');
        const mine = bookingRows.filter(b => String(b.customer_id) === String(cid));
        sel.innerHTML = '<option value="">— General message —</option>' +
          mine.map(b => `<option value="${esc(b.id)}">${esc(b.booking_ref || 'Booking')} — ${esc(b.passenger_name || '')} (${esc(serviceLabel(b.service_type))})</option>`).join('');
      }
      buildMessage();
    });
    form.querySelector('[name=message]').addEventListener('input', updateLink);
    area.querySelector('#wa-refresh').onclick = buildMessage;
    buildMessage();
  }

  // ---- Business Assistant (rule-based, free — paid AI nahi) ---------------
  async function assistantWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">ASSISTANT</span>
            <h2>Business Assistant</h2>
            <p class="muted">Ye summary aapke apne data se rule-based banti hai — free hai,
            koi paid AI API istemal nahi hoti.</p>
          </div>
        </div>
        <div id="assistant-area"><p class="muted">Summary ban rahi hai…</p></div>
      </section>`;
    const area = document.querySelector('#assistant-area');
    const [kpiRes, reportRes, bookingsRes, invRes] = await Promise.all([
      db.rpc('skyora_dashboard_kpis'),
      db.rpc('skyora_monthly_service_report', { p_month: thisMonth() + '-01' }),
      db.from('skyora_bookings').select(isCeo() ? 'status, selling_price, supplier_cost, created_at' : 'status, selling_price, created_at').limit(500),
      db.from('skyora_invoice_balances').select('balance, status').gt('balance', 0).limit(200)
    ]);
    if (activeModule !== 'assistant' || !document.querySelector('#assistant-area')) return;
    const assistErr = kpiRes.error || reportRes.error || bookingsRes.error || invRes.error;
    if (assistErr) {
      area.innerHTML = `<div class="notice error">Summary mukammal nahi ban saki: ${esc(assistErr.message)}</div>`;
      return;
    }
    const kpi = (Array.isArray(kpiRes.data) ? kpiRes.data[0] : kpiRes.data) || {};
    const report = reportRes.data || [];
    const bookings = bookingsRes.data || [];
    const unpaid = (invRes.data || []).filter(i => i.status !== 'cancelled');
    const unpaidTotal = unpaid.reduce((sum, i) => sum + Number(i.balance || 0), 0);
    const topService = [...report].sort((a, b) =>
      Number(b.sales_total || 0) - Number(a.sales_total || 0))[0];
    const pending = bookings.filter(b => b.status === 'pending').length;
    const missingCost = isCeo() ? bookings.filter(b =>
      b.supplier_cost === null && b.status !== 'cancelled').length : 0;
    const lines = [];
    lines.push(`Is month sales <b>${esc(fmtPKR(kpi.month_sales))}</b> hain` +
      (topService && Number(topService.sales_total) > 0
        ? `, sab se zyada sale <b>${esc(serviceLabel(topService.service_type))}</b> se aayi (${esc(fmtPKR(topService.sales_total))}).`
        : '.'));
    if (isCeo()) lines.push(`Month margin <b>${esc(fmtPKR(kpi.month_margin))}</b> hai` +
      (missingCost ? ` — lekin <b>${missingCost}</b> bookings ka supplier cost abhi missing hai, margin provisional hai.` : '.'));
    lines.push(`Cash <b>${esc(fmtPKR(kpi.cash_balance))}</b>, bank <b>${esc(fmtPKR(kpi.bank_balance))}</b>.`);
    lines.push(`Customer se lena (receivables) <b>${esc(fmtPKR(kpi.receivables))}</b>, supplier ko dena (payables) <b>${esc(fmtPKR(kpi.payables))}</b>.`);
    if (unpaid.length) lines.push(`<b>${unpaid.length}</b> invoices ka balance baaki hai: <b>${esc(fmtPKR(unpaidTotal))}</b> — follow-up karein, WhatsApp module se reminder bhej sakte hain.`);
    if (pending) lines.push(`<b>${pending}</b> bookings abhi pending hain — confirm ya cancel kar dein.`);
    if (!unpaid.length && !pending && !missingCost) lines.push('Sab saaf hai — koi pending follow-up nahi. 👍');
    area.innerHTML = `<div class="assistant-lines">${lines.map(l => `<p>${l}</p>`).join('')}</div>
      <div class="toolbar quick-actions">
        <button class="secondary" data-assist="bookings">Bookings dekhein</button>
        <button class="secondary" data-assist="whatsapp">WhatsApp reminder</button>
        <button class="secondary" data-assist="reports">Monthly report</button>
        <button class="secondary" data-assist="finance">Finance</button>
      </div>`;
    area.querySelectorAll('[data-assist]').forEach(b => {
      b.onclick = () => openModule(b.dataset.assist);
    });
  }

  // ---- Users & Roles (CEO only) ------------------------------------------
  // Auth account Supabase Dashboard se banta hai; role yahan set hota hai.
  async function usersWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head"><div>
          <span class="eyebrow">SECURITY</span><h2>Users &amp; Roles</h2>
          <p class="muted">Naya employee account Supabase Dashboard → Authentication → Users → Add user se banayein, phir yahan us ka role set karein. Sales ko cost/margin kabhi nahi dikhega.</p>
        </div></div>
        <div id="users-list"><p class="muted">Loading users…</p></div>
      </section>`;
    const area = document.querySelector('#users-list');
    const { data, error } = await db.from('profiles')
      .select('id, full_name, role, email').order('full_name').limit(200);
    if (activeModule !== 'users') return;
    if (error) { area.innerHTML = `<div class="notice error">${esc(error.message)}</div>`; return; }
    const rows = data || [];
    area.innerHTML = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr></thead>
      <tbody>${rows.map(u => `<tr>
        <td>${esc(u.full_name || '—')}${u.id === currentUser.id ? ' (aap)' : ''}</td>
        <td>${esc(u.email || '—')}</td>
        <td><select data-role-for="${esc(u.id)}" ${u.id === currentUser.id ? 'disabled' : ''}>
          ${['ceo', 'accounts', 'sales', 'employee'].map(r =>
            `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r === 'employee' ? 'no access' : r}</option>`).join('')}
          ${!['ceo', 'accounts', 'sales', 'employee'].includes(u.role)
            ? `<option value="${esc(u.role)}" selected>${esc(u.role)} (purana — badlein)</option>` : ''}
        </select></td>
        <td>${u.id === currentUser.id ? '—' :
          `<button class="secondary" data-save-role="${esc(u.id)}">Save role</button>`}</td>
      </tr>`).join('')}</tbody></table></div>`
      : '<div class="empty-state">Koi profile nahi mila.</div>';
    area.querySelectorAll('[data-save-role]').forEach(btn => {
      btn.onclick = async () => {
        const role = area.querySelector(`[data-role-for="${btn.dataset.saveRole}"]`).value;
        if (!confirm(`Role "${role}" set karein?`)) return;
        const { error: e2 } = await db.from('profiles')
          .update({ role }).eq('id', btn.dataset.saveRole);
        if (e2) { setStatus(e2.message, true); return; }
        setStatus('Role updated. Employee dobara login kare to naya access milega.');
      };
    });
  }

  // ---- Bank/Cash reconciliation (CEO/accounts) ---------------------------
  async function reconciliationView() {
    const area = document.querySelector('#module-data');
    if (!area) return;
    area.innerHTML = '<p class="muted">Loading accounts…</p>';
    const { data: accounts, error } = await db.from('skyora_financial_accounts')
      .select('*').eq('is_active', true).order('account_code').limit(300);
    if (error) return finError(area, error);
    if (!accounts?.length) {
      area.innerHTML = '<div class="empty-state">Pehle Bank/Cash account banayein, phir reconciliation hogi.</div>';
      return;
    }
    area.innerHTML = `<h3>Bank / Cash Reconciliation</h3>
      <p class="muted">System balance opening balance + receipts − payments − expenses − payroll se banta hai. Bank statement / cash count se mila kar farq dekhein.</p>
      <div class="form-grid">
        <label>Account<select id="recon-account">${accounts.map(a =>
          `<option value="${esc(a.id)}">${esc(a.account_name)} (${esc(a.account_kind)})</option>`).join('')}</select></label>
        <label>Statement / counted balance (PKR)<input id="recon-statement" type="number" step="0.01"></label>
      </div>
      <div id="recon-body"><p class="muted">Loading…</p></div>`;
    const load = async () => {
      const body = area.querySelector('#recon-body');
      const acc = accounts.find(a => a.id === area.querySelector('#recon-account').value);
      if (!acc) return;
      const [payRes, expRes, payrRes] = await Promise.all([
        db.from('skyora_payments').select('payment_type, amount')
          .eq('financial_account_id', acc.id).limit(2000),
        db.from('skyora_expenses').select('amount')
          .eq('financial_account_id', acc.id).limit(2000),
        db.from('skyora_payroll_items').select('net_pay, paid_date')
          .eq('financial_account_id', acc.id).not('paid_date', 'is', null).limit(2000)
      ]);
      const err = payRes.error || expRes.error || payrRes.error;
      if (err) return finError(body, err);
      const inflow = (payRes.data || []).filter(x =>
        ['customer_receipt', 'other_income'].includes(x.payment_type))
        .reduce((s, x) => s + Number(x.amount || 0), 0);
      const outflow = (payRes.data || []).filter(x =>
        ['supplier_payment', 'expense'].includes(x.payment_type))
        .reduce((s, x) => s + Number(x.amount || 0), 0);
      const expenses = (expRes.data || []).reduce((s, x) => s + Number(x.amount || 0), 0);
      const payroll = (payrRes.data || []).reduce((s, x) => s + Number(x.net_pay || 0), 0);
      const system = Number(acc.opening_balance || 0) + inflow - outflow - expenses - payroll;
      const stmtRaw = area.querySelector('#recon-statement').value;
      const diff = stmtRaw === '' ? null : Number(stmtRaw) - system;
      body.innerHTML = `<div class="table-wrap"><table><tbody>
        <tr><td>Opening balance</td><td>${esc(fmtPKR(acc.opening_balance))}</td></tr>
        <tr><td>+ Receipts / other income</td><td>${esc(fmtPKR(inflow))}</td></tr>
        <tr><td>− Supplier payments / payment expenses</td><td>${esc(fmtPKR(outflow))}</td></tr>
        <tr><td>− Expenses</td><td>${esc(fmtPKR(expenses))}</td></tr>
        <tr><td>− Payroll paid</td><td>${esc(fmtPKR(payroll))}</td></tr>
        <tr><td><b>System balance</b></td><td><b>${esc(fmtPKR(system))}</b></td></tr>
        ${diff !== null ? `<tr><td><b>Difference (statement − system)</b></td>
          <td><b>${esc(fmtPKR(diff))}</b> ${Math.abs(diff) < 0.005 ? '✓ Reconciled' : '— farq hai, entries check karein'}</td></tr>` : ''}
      </tbody></table></div>`;
    };
    area.querySelector('#recon-account').onchange = load;
    area.querySelector('#recon-statement').oninput = load;
    load();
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
