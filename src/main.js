import { createClient } from '@supabase/supabase-js';
import './style.css';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!SUPABASE_URL || !SUPABASE_KEY) {
  app.innerHTML = '<main class="shell"><section class="panel"><h1>Skyora setup required</h1><p>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Cloudflare Pages.</p></section></main>';
} else {
  const db = createClient(SUPABASE_URL, SUPABASE_KEY);

  const modules = [
    { id:'finance', name:'Finance & Accounting', icon:'💰', table:null, desc:'Chart of accounts, journals and financial reports' },
    { id:'bookings', name:'Travel Bookings', icon:'✈️', table:'skyora_records', desc:'Domestic and international flight and hotel bookings' },
    { id:'tours', name:'Tours & Packages', icon:'🧳', table:'skyora_records', desc:'Local and international tour packages' },
    { id:'visas', name:'Visa Management', icon:'🛂', table:'skyora_records', desc:'Visa applications, documents and status tracking' },
    { id:'corporate', name:'Corporate Travel', icon:'🏢', table:'skyora_records', desc:'Company travel requests and accounts' },
    { id:'sales', name:'Sales & Daily Reports', icon:'📊', table:'skyora_records', desc:'Sales records and daily performance' },
    { id:'customers', name:'Customers & Suppliers', icon:'👥', table:null, desc:'Customer and supplier master records' },
    { id:'banks', name:'Bank Accounts', icon:'🏦', table:null, desc:'Manage company bank accounts' },
    { id:'cash', name:'Cash Accounts', icon:'💵', table:null, desc:'Manage branch cash accounts' },
    { id:'employees', name:'Employees & Payroll', icon:'🧑‍💼', table:'skyora_records', desc:'Employee profiles, attendance and payroll records' },
    { id:'inventory', name:'Inventory & Purchasing', icon:'📦', table:'skyora_records', desc:'Items, stock and purchase records' },
    { id:'whatsapp', name:'WhatsApp Service', icon:'💬', table:null, desc:'Customer messaging integration (API connection required)' },
    { id:'assistant', name:'AI Business Assistant', icon:'🤖', table:null, desc:'AI integration (API connection required)' }
  ];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));

  let currentUser = null;
  let activeModule = null;

  const today = () => new Date().toISOString().slice(0,10);

  function setStatus(message, bad=false) {
    const el = document.querySelector('#status');
    if (el) {
      el.textContent = message;
      el.className = bad ? 'error' : 'success';
    }
  }

  function login(message='') {
    app.innerHTML = `
      <main class="auth-wrap">
        <section class="panel auth">
          <div class="brand-mark">S</div>
          <h1>SKYORA GLOBAL</h1>
          <p class="muted">Travel & Tourism • Business Management</p>
          <h2>Sign in</h2>
          <label>Email address</label>
          <input id="email" type="email" autocomplete="username" placeholder="you@example.com">
          <label>Password</label>
          <input id="password" type="password" autocomplete="current-password" placeholder="Password">
          <button id="signin" class="primary full">Sign in</button>
          <button id="signup" class="secondary full">Create account</button>
          <p id="auth-status">${esc(message)}</p>
        </section>
      </main>`;

    document.querySelector('#signin').onclick = async () => {
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;
      const {error} = await db.auth.signInWithPassword({email,password});
      if (error) document.querySelector('#auth-status').textContent = error.message;
    };

    document.querySelector('#signup').onclick = async () => {
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;

      if (!email || password.length < 8) {
        document.querySelector('#auth-status').textContent =
          'Enter an email and a password of at least 8 characters.';
        return;
      }

      const {error} = await db.auth.signUp({email,password});
      document.querySelector('#auth-status').textContent = error
        ? error.message
        : 'Account request submitted. Follow your Supabase email-confirmation settings.';
    };
  }

  function renderShell() {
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
              <h1 id="page-title">CEO Dashboard</h1>
            </div>
            <div class="user-area">
              <span id="user-email"></span>
              <button id="logout" class="secondary">Sign out</button>
            </div>
          </header>
          <div id="content"></div>
          <p id="status" role="status"></p>
        </main>
      </div>`;

    document.querySelector('#user-email').textContent = currentUser.email || '';
    document.querySelector('#logout').onclick = async () => {
      await db.auth.signOut();
    };

    document.querySelector('#nav').innerHTML =
      `<button class="nav-item selected" data-id="home">⌂ <span>Overview</span></button>` +
      modules.map(m =>
        `<button class="nav-item" data-id="${m.id}">${m.icon} <span>${esc(m.name)}</span></button>`
      ).join('');

    document.querySelectorAll('.nav-item').forEach(b => {
      b.onclick = () => openModule(b.dataset.id);
    });

    dashboard();
  }

  function dashboard() {
    activeModule = 'home';
    document.querySelector('#page-title').textContent = 'CEO Dashboard';

    document.querySelectorAll('.nav-item').forEach(b =>
      b.classList.toggle('selected', b.dataset.id === 'home')
    );

    document.querySelector('#content').innerHTML = `
      <section class="welcome panel">
        <div>
          <span class="eyebrow">WELCOME BACK</span>
          <h2>Skyora Global Travel & Tourism</h2>
          <p>One workspace for travel operations, customers, finance and team management.</p>
        </div>
        <div class="welcome-meta"><b>PKR</b><span>Pakistan</span></div>
      </section>
      <div class="section-heading">
        <div><h2>Business modules</h2><p class="muted">Choose a module to open its workspace.</p></div>
      </div>
      <section class="module-grid">
        ${modules.map(m => `
          <button class="module-card" data-card="${m.id}">
            <span class="module-icon">${m.icon}</span>
            <b>${esc(m.name)}</b>
            <small>${esc(m.desc)}</small>
            <span class="open-label">Open workspace →</span>
          </button>
        `).join('')}
      </section>`;

    document.querySelectorAll('[data-card]').forEach(b => {
      b.onclick = () => openModule(b.dataset.card);
    });
  }

  function openModule(id) {
    if (id === 'home') return dashboard();

    const m = modules.find(x => x.id === id);
    if (!m) return;

    activeModule = id;
    document.querySelector('#page-title').textContent = m.name;

    document.querySelectorAll('.nav-item').forEach(b =>
      b.classList.toggle('selected', b.dataset.id === id)
    );

    if (id === 'finance') return financeWorkspace();
    if (id === 'customers') return partiesWorkspace();
    if (id === 'banks' || id === 'cash') return financialAccountsWorkspace(id);

    if (!m.table) {
      document.querySelector('#content').innerHTML = `
        <section class="panel workspace">
          <div class="module-icon">${m.icon}</div>
          <h2>${esc(m.name)}</h2>
          <p>${esc(m.desc)}.</p>
          <div class="notice">
            <b>Integration required</b>
            <p>This workspace is reserved for the external service connection. It is not active until the provider account, API credentials and server-side integration are configured.</p>
          </div>
        </section>`;
      return;
    }

    recordsWorkspace(m);
  }

  function financeWorkspace() {
    const links = [
      ['Chart of Accounts','chart_of_accounts'],
      ['General Journal','journal_entries'],
      ['General Ledger','general_ledger'],
      ['Trial Balance','trial_balance'],
      ['Profit & Loss','profit_and_loss'],
      ['Balance Sheet','balance_sheet'],
      ['Cash Flow','cash_flow']
    ];

    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">FINANCE</span>
            <h2>Finance & Accounting</h2>
            <p class="muted">Existing accounting database objects</p>
          </div>
          <span class="currency-tag">PKR</span>
        </div>
        <div class="report-grid">
          ${links.map(([label,table]) =>
            `<button class="report-button" data-report="${table}">${esc(label)} <span>→</span></button>`
          ).join('')}
        </div>
        <div id="module-data"></div>
      </section>`;

    document.querySelectorAll('[data-report]').forEach(b => {
      b.onclick = () => loadFinanceReport(b.dataset.report);
    });
  }

  async function loadFinanceReport(table) {
    const area = document.querySelector('#module-data');
    area.innerHTML = '<p class="muted">Loading report…</p>';

    const {data,error} = await db.from(table).select('*').limit(200);

    if (error) {
      area.innerHTML = `<div class="notice error">${esc(error.message)}</div>`;
      return;
    }

    renderTable(area, table.replaceAll('_',' '), data || []);
  }

  function partiesWorkspace() {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">MASTER DATA</span>
            <h2>Customers & Suppliers</h2>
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

    const {data,error} = await db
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

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th><th>Name</th><th>Type</th>
              <th>Phone</th><th>City</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.map(p => `
              <tr>
                <td>${esc(p.party_code)}</td>
                <td>${esc(p.display_name)}</td>
                <td>${p.is_customer?'Customer':''}${p.is_customer&&p.is_supplier?' / ':''}${p.is_supplier?'Supplier':''}</td>
                <td>${esc(p.phone || '—')}</td>
                <td>${esc(p.city || '—')}</td>
                <td>${p.is_active?'Active':'Inactive'}</td>
                <td>
                  <button class="secondary" data-party-toggle="${p.id}" data-active="${p.is_active}">
                    ${p.is_active?'Deactivate':'Activate'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    area.querySelectorAll('[data-party-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const active = btn.dataset.active === 'true';
        const {error} = await db
          .from('skyora_parties')
          .update({is_active:!active,updated_at:new Date().toISOString()})
          .eq('id',btn.dataset.partyToggle);

        if (error) {
          setStatus(error.message,true);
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
        party_code:String(f.get('party_code')).trim(),
        display_name:String(f.get('display_name')).trim(),
        legal_name:String(f.get('legal_name') || '').trim() || null,
        party_kind:String(f.get('party_kind')),
        is_customer:isCustomer,
        is_supplier:isSupplier,
        phone:String(f.get('phone') || '').trim() || null,
        email:String(f.get('email') || '').trim() || null,
        tax_number:String(f.get('tax_number') || '').trim() || null,
        country_code:String(f.get('country_code') || 'PK').trim().toUpperCase(),
        city:String(f.get('city') || '').trim() || null,
        address:String(f.get('address') || '').trim() || null,
        notes:String(f.get('notes') || '').trim() || null,
        created_by:currentUser.id
      };

      status.textContent = 'Saving…';

      const {error} = await db.from('skyora_parties').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      setStatus('Party saved.');
      loadParties();
    };
  }

  function financialAccountsWorkspace(kind) {
    const isBank = kind === 'banks';
    const label = isBank ? 'Bank Accounts' : 'Cash Accounts';
    const accountKind = isBank ? 'bank' : 'cash';

    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">FINANCIAL MASTER DATA</span>
            <h2>${label}</h2>
            <p class="muted">Bank and cash accounts are stored in the shared financial accounts register.</p>
          </div>
          <button class="primary" id="add-financial">+ Add ${isBank?'bank':'cash'} account</button>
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

    const {data,error} = await db
      .from('skyora_financial_accounts')
      .select('*')
      .eq('account_kind',kind)
      .order('account_code')
      .limit(300);

    if (error) {
      area.innerHTML = `<div class="notice error">Could not load ${kind} accounts: ${esc(error.message)}</div>`;
      return;
    }

    if (!data?.length) {
      area.innerHTML = `<div class="empty-state">No ${kind} accounts yet. Use the Add button to create one.</div>`;
      return;
    }

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th><th>Account name</th>
              ${kind==='bank'?'<th>Bank</th><th>Account title</th><th>Masked number</th>':''}
              <th>Currency</th><th>Opening balance</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.map(a => `
              <tr>
                <td>${esc(a.account_code)}</td>
                <td>${esc(a.account_name)}</td>
                ${kind==='bank'?`
                  <td>${esc(a.bank_name || '—')}</td>
                  <td>${esc(a.account_title || '—')}</td>
                  <td>${esc(a.account_number_masked || '—')}</td>
                `:''}
                <td>${esc(a.currency)}</td>
                <td>${Number(a.opening_balance || 0).toLocaleString('en-PK',{minimumFractionDigits:2})}</td>
                <td><span class="status-pill">${a.is_active?'Active':'Inactive'}</span></td>
                <td>
                  <button class="secondary" data-fin-toggle="${a.id}" data-active="${a.is_active}">
                    ${a.is_active?'Deactivate':'Activate'}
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

        const {error} = await db
          .from('skyora_financial_accounts')
          .update({is_active:!active,updated_at:new Date().toISOString()})
          .eq('id',btn.dataset.finToggle);

        if (error) {
          setStatus(error.message,true);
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
        <h3>New ${isBank?'bank':'cash'} account</h3>
        <div class="form-grid">
          <label>Account code<input name="account_code" required maxlength="40" placeholder="${isBank?'BANK-001':'CASH-ISB-001'}"></label>
          <label>Account name<input name="account_name" required maxlength="180" placeholder="${isBank?'Main bank account':'Islamabad cash'}"></label>
          ${isBank?`
            <label>Bank name<input name="bank_name" required maxlength="120"></label>
            <label>Bank branch<input name="bank_branch" maxlength="120"></label>
            <label>Account title<input name="account_title" maxlength="180"></label>
            <label>Account number (masked only)<input name="account_number_masked" maxlength="80" placeholder="****1234"></label>
            <label>IBAN (masked only)<input name="iban_masked" maxlength="80" placeholder="PK** **** **** ****"></label>
          `:''}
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
        account_code:String(f.get('account_code')).trim(),
        account_name:String(f.get('account_name')).trim(),
        account_kind:kind,
        currency:String(f.get('currency')),
        opening_balance:Number(f.get('opening_balance') || 0),
        notes:String(f.get('notes') || '').trim() || null,
        created_by:currentUser.id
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

      const {error} = await db.from('skyora_financial_accounts').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      setStatus('Account saved.');
      loadFinancialAccounts(kind);
    };
  }

  function recordsWorkspace(module) {
    document.querySelector('#content').innerHTML = `
      <section class="panel workspace">
        <div class="workspace-head">
          <div>
            <span class="eyebrow">OPERATIONS</span>
            <h2>${esc(module.name)}</h2>
            <p class="muted">${esc(module.desc)}</p>
          </div>
          <button class="primary" id="add-record">+ Add record</button>
        </div>
        <div id="record-form"></div>
        <div id="record-list"><p class="muted">Loading records…</p></div>
      </section>`;

    document.querySelector('#add-record').onclick = () => recordForm(module);
    loadRecords(module);
  }

  async function loadRecords(module) {
    const area = document.querySelector('#record-list');

    const {data,error} = await db
      .from('skyora_records')
      .select('*')
      .eq('module',module.id)
      .order('created_at',{ascending:false})
      .limit(200);

    if (error) {
      area.innerHTML = `<div class="notice error">Could not load records: ${esc(error.message)}. Check database permissions.</div>`;
      return;
    }

    if (!data.length) {
      area.innerHTML = '<div class="empty-state">No records yet. Use “Add record” to create the first one.</div>';
      return;
    }

    area.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Title</th><th>Date</th><th>Status</th><th>Amount (PKR)</th><th>Reference</th></tr>
          </thead>
          <tbody>
            ${data.map(r => `
              <tr>
                <td>${esc(r.title)}</td>
                <td>${esc(r.record_date || '—')}</td>
                <td><span class="status-pill">${esc(r.status || 'Open')}</span></td>
                <td>${Number(r.amount || 0).toLocaleString('en-PK',{minimumFractionDigits:2})}</td>
                <td>${esc(r.reference || '—')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function recordForm(module) {
    const area = document.querySelector('#record-form');

    area.innerHTML = `
      <form id="new-record" class="record-form">
        <h3>New ${esc(module.name)} record</h3>
        <div class="form-grid">
          <label>Title / Customer / Booking name<input name="title" required maxlength="180" placeholder="Enter a clear name"></label>
          <label>Date<input name="record_date" type="date" value="${today()}"></label>
          <label>Status
            <select name="status">
              <option>Open</option><option>Pending</option><option>Confirmed</option>
              <option>Completed</option><option>Cancelled</option>
            </select>
          </label>
          <label>Amount (PKR)<input name="amount" type="number" min="0" step="0.01" value="0"></label>
          <label>Reference<input name="reference" maxlength="80" placeholder="Booking / invoice reference"></label>
          <label>Contact<input name="contact" maxlength="120" placeholder="Phone or email"></label>
        </div>
        <label>Notes<textarea name="notes" rows="3" maxlength="3000"></textarea></label>
        <div class="form-actions">
          <button class="primary" type="submit">Save record</button>
          <button class="secondary" type="button" id="cancel-record">Cancel</button>
        </div>
        <p id="form-status"></p>
      </form>`;

    document.querySelector('#cancel-record').onclick = () => {
      area.innerHTML = '';
    };

    document.querySelector('#new-record').onsubmit = async e => {
      e.preventDefault();

      const f = new FormData(e.currentTarget);

      const payload = {
        module:module.id,
        title:String(f.get('title')).trim(),
        record_date:f.get('record_date') || null,
        status:f.get('status'),
        amount:Number(f.get('amount') || 0),
        currency:'PKR',
        reference:String(f.get('reference') || '').trim() || null,
        contact:String(f.get('contact') || '').trim() || null,
        notes:String(f.get('notes') || '').trim() || null,
        created_by:currentUser.id
      };

      const status = document.querySelector('#form-status');
      status.textContent = 'Saving…';

      const {error} = await db.from('skyora_records').insert(payload);

      if (error) {
        status.textContent = error.message;
        return;
      }

      area.innerHTML = '';
      await loadRecords(module);
      setStatus('Record saved.');
    };
  }

  function renderTable(area,title,rows) {
    if (!rows.length) {
      area.innerHTML = `<div class="empty-state"><h3>${esc(title)}</h3>No records to display yet.</div>`;
      return;
    }

    const cols = Object.keys(rows[0]);

    area.innerHTML = `
      <h3>${esc(title)}</h3>
      <div class="table-wrap">
        <table>
          <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                ${cols.map(c => `<td>${esc(r[c] === null ? '—' : r[c])}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
  }

  db.auth.onAuthStateChange((_event,session) => {
    if (session) {
      currentUser = session.user;
      renderShell();
    } else {
      currentUser = null;
      login();
    }
  });

  db.auth.getSession().then(({data,error}) => {
    if (error) login(error.message);
    else if (data.session) {
      currentUser = data.session.user;
      renderShell();
    } else {
      login();
    }
  });
}
    app.innerHTML = `<main class="auth-wrap"><section class="panel auth">
      <div class="brand-mark">S</div><h1>SKYORA GLOBAL</h1>
      <p class="muted">Travel & Tourism • Business Management</p>
      <h2>Sign in</h2>
      <label>Email address</label><input id="email" type="email" autocomplete="username" placeholder="you@example.com">
      <label>Password</label><input id="password" type="password" autocomplete="current-password" placeholder="Password">
      <button id="signin" class="primary full">Sign in</button>
      <button id="signup" class="secondary full">Create account</button>
      <p id="auth-status">${esc(message)}</p>
    </section></main>`;
    document.querySelector('#signin').onclick = async () => {
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;
      const {error} = await db.auth.signInWithPassword({email,password});
      if (error) document.querySelector('#auth-status').textContent = error.message;
    };
    document.querySelector('#signup').onclick = async () => {
      const email = document.querySelector('#email').value.trim();
      const password = document.querySelector('#password').value;
      if (!email || password.length < 8) {
        document.querySelector('#auth-status').textContent = 'Enter an email and a password of at least 8 characters.';
        return;
      }
      const {error} = await db.auth.signUp({email,password});
      document.querySelector('#auth-status').textContent = error ? error.message : 'Account request submitted. Follow your Supabase email-confirmation settings.';
    };
  }

  function renderShell() {
    app.innerHTML = `<div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark small">S</span><div><b>SKYORA</b><small>GLOBAL ERP</small></div></div>
        <nav id="nav"></nav>
        <div class="side-foot"><small>Islamabad, Pakistan</small><small>Base currency: PKR</small></div>
      </aside>
      <main class="main-area">
        <header class="topbar"><div><span class="eyebrow">BUSINESS MANAGEMENT</span><h1 id="page-title">CEO Dashboard</h1></div>
          <div class="user-area"><span id="user-email"></span><button id="logout" class="secondary">Sign out</button></div>
        </header>
        <div id="content"></div><p id="status" role="status"></p>
      </main>
    </div>`;
    document.querySelector('#user-email').textContent = currentUser.email || '';
    document.querySelector('#logout').onclick = async () => { await db.auth.signOut(); };
    document.querySelector('#nav').innerHTML = `<button class="nav-item selected" data-id="home">⌂ <span>Overview</span></button>` +
      modules.map(m=>`<button class="nav-item" data-id="${m.id}">${m.icon} <span>${esc(m.name)}</span></button>`).join('');
    document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>openModule(b.dataset.id));
    dashboard();
  }

  function dashboard() {
    activeModule = 'home';
    document.querySelector('#page-title').textContent = 'CEO Dashboard';
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('selected',b.dataset.id==='home'));
    document.querySelector('#content').innerHTML = `
      <section class="welcome panel"><div><span class="eyebrow">WELCOME BACK</span><h2>Skyora Global Travel & Tourism</h2>
      <p>One workspace for travel operations, customers, finance and team management.</p></div><div class="welcome-meta"><b>PKR</b><span>Pakistan</span></div></section>
      <div class="section-heading"><div><h2>Business modules</h2><p class="muted">Choose a module to open its workspace.</p></div></div>
      <section class="module-grid">${modules.map(m=>`<button class="module-card" data-card="${m.id}"><span class="module-icon">${m.icon}</span><b>${esc(m.name)}</b><small>${esc(m.desc)}</small><span class="open-label">Open workspace →</span></button>`).join('')}</section>`;
    document.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>openModule(b.dataset.card));
  }

  function openModule(id) {
    if (id==='home') return dashboard();
    const m = modules.find(x=>x.id===id);
    if (!m) return;
    activeModule = id;
    document.querySelector('#page-title').textContent = m.name;
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('selected',b.dataset.id===id));
    if (id==='finance') return financeWorkspace();
    if (!m.table) {
      document.querySelector('#content').innerHTML = `<section class="panel workspace"><div class="module-icon">${m.icon}</div><h2>${esc(m.name)}</h2><p>${esc(m.desc)}.</p><div class="notice"><b>Integration required</b><p>This workspace is reserved for the external service connection. It is not active until the provider account, API credentials and server-side integration are configured.</p></div></section>`;
      return;
    }
    recordsWorkspace(m);
  }

  function financeWorkspace() {
    const links = [
      ['Chart of Accounts','chart_of_accounts'],['General Journal','journal_entries'],
      ['General Ledger','general_ledger'],['Trial Balance','trial_balance'],
      ['Profit & Loss','profit_and_loss'],['Balance Sheet','balance_sheet'],['Cash Flow','cash_flow']
    ];
    document.querySelector('#content').innerHTML = `<section class="panel workspace"><div class="workspace-head"><div><span class="eyebrow">FINANCE</span><h2>Finance & Accounting</h2><p class="muted">Existing accounting database objects</p></div><span class="currency-tag">PKR</span></div>
      <div class="report-grid">${links.map(([label,table])=>`<button class="report-button" data-report="${table}">${esc(label)} <span>→</span></button>`).join('')}</div>
      <div id="module-data"></div></section>`;
    document.querySelectorAll('[data-report]').forEach(b=>b.onclick=()=>loadFinanceReport(b.dataset.report));
  }

  async function loadFinanceReport(table) {
    const area = document.querySelector('#module-data');
    area.innerHTML = '<p class="muted">Loading report…</p>';
    const {data,error} = await db.from(table).select('*').limit(200);
    if (error) { area.innerHTML = `<div class="notice error">${esc(error.message)}</div>`; return; }
    renderTable(area, table.replaceAll('_',' '), data || []);
  }

  function recordsWorkspace(module) {
    document.querySelector('#content').innerHTML = `<section class="panel workspace">
      <div class="workspace-head"><div><span class="eyebrow">OPERATIONS</span><h2>${esc(module.name)}</h2><p class="muted">${esc(module.desc)}</p></div>
      <button class="primary" id="add-record">+ Add record</button></div>
      <div id="record-form"></div><div id="record-list"><p class="muted">Loading records…</p></div></section>`;
    document.querySelector('#add-record').onclick = () => recordForm(module);
    loadRecords(module);
  }

  async function loadRecords(module) {
    const area = document.querySelector('#record-list');
    const {data,error} = await db.from('skyora_records').select('*').eq('module',module.id).order('created_at',{ascending:false}).limit(200);
    if (error) { area.innerHTML = `<div class="notice error">Could not load records: ${esc(error.message)}. Check that the SQL setup has been run and your user has permission.</div>`; return; }
    if (!data.length) { area.innerHTML = '<div class="empty-state">No records yet. Use “Add record” to create the first one.</div>'; return; }
    area.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Title</th><th>Date</th><th>Status</th><th>Amount (PKR)</th><th>Reference</th></tr></thead><tbody>
      ${data.map(r=>`<tr><td>${esc(r.title)}</td><td>${esc(r.record_date || '—')}</td><td><span class="status-pill">${esc(r.status || 'Open')}</span></td><td>${Number(r.amount||0).toLocaleString('en-PK',{minimumFractionDigits:2})}</td><td>${esc(r.reference || '—')}</td></tr>`).join('')}
      </tbody></table></div>`;
  }

  function recordForm(module) {
    const area = document.querySelector('#record-form');
    area.innerHTML = `<form id="new-record" class="record-form">
      <h3>New ${esc(module.name)} record</h3>
      <div class="form-grid">
        <label>Title / Customer / Booking name<input name="title" required maxlength="180" placeholder="Enter a clear name"></label>
        <label>Date<input name="record_date" type="date"></label>
        <label>Status<select name="status"><option>Open</option><option>Pending</option><option>Confirmed</option><option>Completed</option><option>Cancelled</option></select></label>
        <label>Amount (PKR)<input name="amount" type="number" min="0" step="0.01" value="0"></label>
        <label>Reference<input name="reference" maxlength="80" placeholder="Booking / invoice reference"></label>
        <label>Contact<input name="contact" maxlength="120" placeholder="Phone or email"></label>
      </div>
      <label>Notes<textarea name="notes" rows="3" maxlength="3000"></textarea></label>
      <div class="form-actions"><button class="primary" type="submit">Save record</button><button class="secondary" type="button" id="cancel-record">Cancel</button></div>
      <p id="form-status"></p></form>`;
    document.querySelector('#cancel-record').onclick=()=>area.innerHTML='';
    document.querySelector('#new-record').onsubmit=async e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      const payload={module:module.id,title:String(f.get('title')).trim(),record_date:f.get('record_date')||null,status:f.get('status'),amount:Number(f.get('amount')||0),currency:'PKR',reference:String(f.get('reference')||'').trim()||null,contact:String(f.get('contact')||'').trim()||null,notes:String(f.get('notes')||'').trim()||null,created_by:currentUser.id};
      const status=document.querySelector('#form-status'); status.textContent='Saving…';
      const {error}=await db.from('skyora_records').insert(payload);
      if(error){status.textContent=error.message;return;}
      area.innerHTML=''; await loadRecords(module); setStatus('Record saved.');
    };
  }

  function renderTable(area,title,rows) {
    if (!rows.length) { area.innerHTML=`<div class="empty-state"><h3>${esc(title)}</h3>No records to display yet.</div>`; return; }
    const cols=Object.keys(rows[0]);
    area.innerHTML=`<h3>${esc(title)}</h3><div class="table-wrap"><table><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${esc(r[c]===null?'—':r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  db.auth.onAuthStateChange((_event,session)=>{
    if(session){currentUser=session.user;renderShell();}
    else{currentUser=null;login();}
  });
  db.auth.getSession().then(({data,error})=>{
    if(error) login(error.message);
    else if(data.session){currentUser=data.session.user;renderShell();}
    else login();
  });
}
