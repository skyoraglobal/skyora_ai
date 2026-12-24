
import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!url || !key) {
  app.innerHTML = '<h2>Skyora setup error</h2><p>Please check your Supabase environment variables in Cloudflare.</p>';
} else {
  const supabase = createClient(url, key);

  const modules = [
    ['Finance & Accounting', 'Manage accounts, expenses, income and financial reports.', '💰'],
    ['Travel Bookings', 'Manage local, international and corporate travel bookings.', '✈️'],
    ['Sales & Daily Reports', 'Monitor sales, targets and daily business performance.', '📊'],
    ['Customers & Suppliers', 'Manage customer records and supplier information.', '👥'],
    ['Employees & Payroll', 'Manage staff, attendance and payroll.', '🧑‍💼'],
    ['Inventory & Purchasing', 'Manage inventory, purchases and stock records.', '📦'],
    ['AI Business Assistant', 'Get help with business questions and operations.', '🤖']
  ];

  function showLogin(message = '') {
    app.innerHTML = `
      <main class="skyora">
        <section class="panel login">
          <h1>SKYORA GLOBAL</h1>
          <p>Travel & Tourism Business Management</p>
          <h2>CEO Login</h2>
          <label>Email</label>
          <input id="email" type="email" placeholder="Enter your email">
          <label>Password</label>
          <input id="password" type="password" placeholder="Enter your password">
          <button id="signin">Sign in</button>
          <button id="signup" class="secondary">Create account</button>
          <p id="status">${message}</p>
        </section>
      </main>`;

    const status = document.querySelector('#status');

    document.querySelector('#signin').onclick = async () => {
      status.textContent = 'Signing in...';
      const { error } = await supabase.auth.signInWithPassword({
        email: document.querySelector('#email').value.trim(),
        password: document.querySelector('#password').value
      });
      status.textContent = error ? error.message : 'Login successful.';
    };

    document.querySelector('#signup').onclick = async () => {
      status.textContent = 'Creating account...';
      const { error } = await supabase.auth.signUp({
        email: document.querySelector('#email').value.trim(),
        password: document.querySelector('#password').value
      });
      status.textContent = error ? error.message : 'Account created. You can now sign in.';
    };
  }

  function showDashboard(email) {
    app.innerHTML = `
      <main class="skyora">
        <header class="topbar">
          <div>
            <h1>SKYORA GLOBAL</h1>
            <p>Travel & Tourism | CEO Dashboard</p>
          </div>
          <button id="logout" class="secondary">Sign out</button>
        </header>

        <section class="welcome panel">
          <h2>Welcome, CEO</h2>
          <p>${email}</p>
          <p>Head Office: Islamabad, Pakistan | Currency: PKR</p>
          <p>Registration status: Confirmed</p>
        </section>

        <h2>Business Management</h2>
        <section class="modules">
          ${modules.map((m, i) => `
            <button class="module panel" data-module="${i}">
              <span class="module-icon">${m[2]}</span>
              <strong>${m[0]}</strong>
              <small>${m[1]}</small>
              <span>Open module →</span>
            </button>
          `).join('')}
        </section>
        <section id="module-view" class="panel">
          <h2>Welcome to Skyora</h2>
          <p>Select a business module above to get started.</p>
        </section>
      </main>`;

    document.querySelector('#logout').onclick = async () => {
      await supabase.auth.signOut();
      showLogin('You have signed out.');
    };

    document.querySelectorAll('[data-module]').forEach(button => {
      button.onclick = () => {
        const module = modules[Number(button.dataset.module)];
        document.querySelector('#module-view').innerHTML = `
          <h2>${module[2]} ${module[0]}</h2>
          <p>${module[1]}</p>
          <p>This module is ready for the next development stage.</p>
        `;
      };
    });
  }

  async function startApp() {
    const { data: { session } } = await supabase.auth.getSession();

    if (session) {
      showDashboard(session.user.email);
    } else {
      showLogin();
    }
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session) {
      showDashboard(session.user.email);
    } else {
      showLogin();
    }
  });

  startApp();
}
