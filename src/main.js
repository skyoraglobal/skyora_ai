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
    { id:'customers', name:'Customers & Suppliers', icon:'👥', table:'skyora_records', desc:'Customer and supplier relationship records' },
    { id:'employees', name:'Employees & Payroll', icon:'🧑‍💼', table:'skyora_records', desc:'Employee profiles, attendance and payroll records' },
    { id:'inventory', name:'Inventory & Purchasing', icon:'📦', table:'skyora_records', desc:'Items, stock and purchase records' },
    { id:'whatsapp', name:'WhatsApp Service', icon:'💬', table:null, desc:'Customer messaging integration (API connection required)' },
    { id:'assistant', name:'AI Business Assistant', icon:'🤖', table:null, desc:'AI integration (API connection required)' }
  ];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let currentUser = null;
  let activeModule = null;

  function setStatus(message, bad=false) {
    const el = document.querySelector('#status');
    if (el) { el.textContent = message; el.className = bad ? 'error' : 'success'; }
  }

  function login(message='') {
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
