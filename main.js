import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!url || !key) {
  app.innerHTML = `<main><h1>Skyora Global</h1><p>Supabase is not connected yet.</p><p>Deployment setup must add the Project URL and publishable key as environment variables.</p></main>`;
} else {
  const supabase = createClient(url, key);
  app.innerHTML = `
    <main>
      <header><p class="eyebrow">SKYORA GLOBAL TRAVEL & TOURISM</p><h1>Business Portal</h1><p>Online-first foundation · Pakistan</p></header>
      <section class="panel">
        <h2>Sign in</h2>
        <label>Email<input id="email" type="email" autocomplete="email" placeholder="you@example.com"></label>
        <label>Password<input id="password" type="password" autocomplete="current-password" placeholder="Password"></label>
        <button id="signin">Sign in</button>
        <button class="secondary" id="signup">Create account</button>
        <p id="status" role="status"></p>
      </section>
      <section class="panel"><h2>Company setup</h2><p>Skyora Global Travel and Tourism</p><p>Islamabad, Pakistan · Base currency: PKR</p><p>Registration status: Pending confirmation</p></section>
    </main>`;
  const status = document.querySelector('#status');
  document.querySelector('#signin').onclick = async () => {
    status.textContent = 'Signing in…';
    const { error } = await supabase.auth.signInWithPassword({
      email: document.querySelector('#email').value,
      password: document.querySelector('#password').value
    });
    status.textContent = error ? error.message : 'Signed in successfully.';
  };
  document.querySelector('#signup').onclick = async () => {
    status.textContent = 'Creating account…';
    const { error } = await supabase.auth.signUp({
      email: document.querySelector('#email').value,
      password: document.querySelector('#password').value
    });
    status.textContent = error ? error.message : 'Account request submitted. Check your email if confirmation is enabled.';
  };
}
