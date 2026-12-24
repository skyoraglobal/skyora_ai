
import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!url || !key) {
  app.innerHTML = '<h2>Skyora setup error: Check Supabase settings.</h2>';
} else {
  const supabase = createClient(url, key);

  const modules = [
    'Finance & Accounting',
    'Travel Bookings',
    'Sales & Daily Reports',
    'Customers & Suppliers',
    'Employees & Payroll',
    'Inventory & Purchasing',
    'AI Business Assistant'
  ];

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[c]);

  function message(text, error = false) {
    const el = document.querySelector('#status');
    if (el) {
      el.textContent = text;
      el.style.color = error ? 'red' : 'green';
    }
  }

  function showLogin(note = '') {
    app.innerHTML = `
      <main class="skyora">
        <section class="panel">
          <h1>SKYORA GLOBAL</h1>
          <p>Travel & Tourism Management</p>
          <h2>CEO Login</h2>
          <input id="email" type="email" placeholder="Email">
          <input id="password" type="password" placeholder="Password">
          <button id="signin">Sign in</button>
          <button id="signup">Create account</button>
          <p id="status">${esc(note)}</p>
        </section>
      </main>`;

    document.querySelector('#signin').onclick = async () => {
      const { error } = await supabase.auth.signInWithPassword({
        email: document.querySelector('#email').value.trim(),
        password: document.querySelector('#password').value
      });
      message(error ? error.message : 'Signing in...');
    };

    document.querySelector('#signup').onclick = async () => {
      const { error } = await supabase.auth.signUp({
        email: document.querySelector('#email').value.trim(),
        password: document.querySelector('#password').value
      });
      message(error ? error.message : 'Account created. Sign in to continue.');
    };
  }

  function showDashboard(email) {
    app.innerHTML = `
      <main class="skyora">
        <header class="panel">
          <h1>SKYORA GLOBAL</h1>
          <p>CEO Business Dashboard</p>
          <p>${esc(email)}</p>
          <p>Islamabad, Pakistan | Currency: PKR</p>
          <button id="logout">Sign out</button>
        </header>

        <section class="modules">
          ${modules.map((name, i) => `
            <button class="panel module" data-module="${i}">
              <strong>${['💰','✈️','📊','👥','🧑‍💼','📦','🤖'][i]}
              ${name}</strong>
            </button>
          `).join('')}
        </section>

        <section class="panel" id="workspace">
          <h2>Welcome to Skyora</h2>
          <p>Select Finance & Accounting to open the accounting system.</p>
        </section>
        <p id="status"></p>
      </main>`;

    document.querySelector('#logout').onclick = async () => {
      await supabase.auth.signOut();
    };

    document.querySelectorAll('[data-module]').forEach(button => {
      button.onclick = () => {
        const index = Number(button.dataset.module);
        if (index === 0) {
          showFinance();
        } else {
          document.querySelector('#workspace').innerHTML = `
            <h2>${modules[index]}</h2>
            <p>This module is awaiting its development stage.</p>`;
        }
      };
    });
  }

  async function showFinance() {
    const workspace = document.querySelector('#workspace');

    workspace.innerHTML = `
      <h2>💰 Finance & Accounting</h2>
      <p>Skyora Global | PKR</p>
      <div class="modules">
        <button data-report="accounts">Chart of Accounts</button>
        <button data-report="journal">General Journal</button>
        <button data-report="ledger">General Ledger</button>
        <button data-report="trial_balance">Trial Balance</button>
        <button data-report="profit_and_loss">Profit & Loss</button>
        <button data-report="balance_sheet">Balance Sheet</button>
        <button data-report="cash_flow">Cash Flow</button>
      </div>
      <div id="finance-content">
        <h3>Accounting Centre</h3>
        <p>Select an accounting section above.</p>
      </div>`;

    workspace.querySelectorAll('[data-report]').forEach(button => {
      button.onclick = () => openSection(button.dataset.report);
    });
  }

  async function openSection(section) {
    const area = document.querySelector('#finance-content');
    area.innerHTML = '<p>Loading...</p>';

    if (section === 'journal') {
      await journalForm();
      return;
    }

    const sources = {
      accounts: ['chart_of_accounts', 'Account Code', 'account_code'],
      ledger: ['general_ledger', 'Date', 'entry_date'],
      trial_balance: ['trial_balance', 'Account Code', 'account_code'],
      profit_and_loss: ['profit_and_loss', 'Account Code', 'account_code'],
      balance_sheet: ['balance_sheet', 'Account Code', 'account_code'],
      cash_flow: ['cash_flow', 'Date', 'entry_date']
    };

    const config = sources[section];
    if (!config) return;

    const { data, error } = await supabase
      .from(config[0])
      .select('*')
      .limit(200);

    if (error) {
      area.innerHTML = `<p>Unable to load report: ${esc(error.message)}</p>`;
      return;
    }

    if (!data || data.length === 0) {
      area.innerHTML = `<h3>${esc(section.replaceAll('_', ' '))}</h3>
        <p>No records yet. This is normal before transactions are entered.</p>`;
      return;
    }

    const columns = Object.keys(data[0]);

    area.innerHTML = `
      <h3>${esc(section.replaceAll('_', ' '))}</h3>
      <div style="overflow-x:auto">
        <table>
          <thead><tr>
            ${columns.map(c => `<th>${esc(c)}</th>`).join('')}
          </tr></thead>
          <tbody>
            ${data.map(row => `<tr>
              ${columns.map(c => `<td>${esc(row[c])}</td>`).join('')}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  async function journalForm() {
    const area = document.querySelector('#finance-content');

    const { data: accounts, error } = await supabase
      .from('chart_of_accounts')
      .select('id, account_code, account_name, account_type')
      .eq('is_active', true)
      .order('account_code');

    if (error) {
      area.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }

    const options = accounts.map(a =>
      `<option value="${a.id}">${esc(a.account_code)} - ${esc(a.account_name)}</option>`
    ).join('');

    area.innerHTML = `
      <h3>General Journal Entry</h3>
      <label>Date</label>
      <input type="date" id="entry-date"
        value="${new Date().toLocaleDateString('en-CA')}">

      <label>Description</label>
      <input id="entry-description" placeholder="Transaction details">

      <label>Reference Number</label>
      <input id="entry-reference" placeholder="Optional reference">

      <label>Debit Account</label>
      <select id="debit-account">${options}</select>

      <label>Credit Account</label>
      <select id="credit-account">${options}</select>

      <label>Amount (PKR)</label>
      <input type="number" id="entry-amount"
        min="0.01" step="0.01" placeholder="Enter amount">

      <button id="save-entry">Save and Post Entry</button>
      <p id="journal-status"></p>
      <p>Debit and credit must be equal. Entries are posted only after validation.</p>`;

    document.querySelector('#save-entry').onclick = async () => {
      const date = document.querySelector('#entry-date').value;
      const description = document.querySelector('#entry-description').value.trim();
      const reference = document.querySelector('#entry-reference').value.trim();
      const debitAccount = document.querySelector('#debit-account').value;
      const creditAccount = document.querySelector('#credit-account').value;
      const amount = Number(document.querySelector('#entry-amount').value);
      const status = document.querySelector('#journal-status');

      if (!date || !description || !amount || amount <= 0 ||
          !debitAccount || !creditAccount ||
          debitAccount === creditAccount) {
        status.textContent = 'Enter valid details and select two different accounts.';
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        status.textContent = 'Please sign in again.';
        return;
      }

      status.textContent = 'Saving transaction...';

      const { data: entry, error: entryError } = await supabase
        .from('journal_entries')
        .insert({
          entry_date: date,
          reference_number: reference || null,
          description,
          currency: 'PKR',
          status: 'draft',
          created_by: userData.user.id
        })
        .select()
        .single();

      if (entryError) {
        status.textContent = entryError.message;
        return;
      }

      const { error: linesError } = await supabase
        .from('journal_lines')
        .insert([
          {
            journal_entry_id: entry.id,
            account_id: Number(debitAccount),
            description,
            debit: amount,
            credit: 0
          },
          {
            journal_entry_id: entry.id,
            account_id: Number(creditAccount),
            description,
            debit: 0,
            credit: amount
          }
        ]);

      if (linesError) {
        status.textContent = 'Entry saved as draft, but lines failed: ' + linesError.message;
        return;
      }

      const { error: postError } = await supabase
        .from('journal_entries')
        .update({ status: 'posted' })
        .eq('id', entry.id);

      if (postError) {
        status.textContent = 'Entry saved as draft. Posting failed: ' + postError.message;
        return;
      }

      status.textContent = 'Success! Journal entry posted. PKR ' + amount.toFixed(2);
    };
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session) {
      showDashboard(session.user.email);
    } else {
      showLogin();
    }
  });

  async function startApp() {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      showLogin(error.message);
    } else if (data.session) {
      showDashboard(data.session.user.email);
    } else {
      showLogin();
    }
  }

  startApp();
}
