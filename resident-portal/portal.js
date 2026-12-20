'use strict';
const byId = id => document.getElementById(id);
const email = byId('login-email');
const password = byId('login-password');
const submit = byId('sign-in');
const errorBox = byId('login-error');
const guest = 'resident@vincetigo.com';
const key = 'vincetigo_session';
const params = new URLSearchParams(location.search);
const unit = ['apartment-2', 'apartment-3'].includes(params.get('unit')) ? params.get('unit') : '';
let generation = 0;

// Keep existing portfolio bookmarks useful after separating the login and homepage.
if (['#properties', '#contact', '#about'].includes(location.hash)) location.replace('/' + location.hash);
try {
  localStorage.removeItem(key);
  localStorage.removeItem('vincetigo_auth_role');
  localStorage.removeItem('vincetigo_user_email');
} catch { /* Cookie-only guest access still works. */ }

async function api(path, body, bearer) {
  const headers = { Accept: 'application/json' };
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
    cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Service unavailable');
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error('Request failed'), {status: response.status});
  return data;
}
function message(text = '') {
  errorBox.textContent = text;
  errorBox.hidden = !text;
}
function showLogin(reason) {
  generation++;
  byId('dashboard').hidden = true;
  byId('login').hidden = false;
  document.title = 'Resident sign in | Vincetigo';
  byId('login-form').reset();
  reveal(false);
  message(reason);
  submit.disabled = false;
  byId('refresh').disabled = false;
  byId('summary').hidden = true;
  byId('checked').textContent = '';
  byId('explanation').textContent = '';
  byId('status').textContent = 'Checking Square…';
}
function reveal(show) {
  password.type = show ? 'text' : 'password';
  byId('reveal').setAttribute('aria-pressed', String(show));
  byId('reveal').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
}
byId('reveal').onclick = () => reveal(password.type === 'password');
byId('use-guest').onclick = () => {
  email.value = guest;
  password.value = '';
  reveal(false);
  message();
  password.focus();
};

const states = {
  unconfigured: ['Square is not connected', 'The site owner needs to add the Square Sandbox access token. You can sign in, but no billing data is available yet.'],
  'no-customer': ['Test customer not found', 'Square Sandbox responded. Create a test customer with this guest email, then check again.'],
  'no-subscription': ['No test subscription yet', 'Square found the guest customer. Add a monthly subscription in Sandbox, then check again.'],
  ambiguous: ['Choose one subscription', 'More than one record matched. The site owner can select a specific subscription in the Worker settings.'],
  'not-monthly': ['Monthly plan needed', 'The selected test plan does not have a verified monthly schedule.'],
  mismatch: ['Account mismatch', 'The selected Square records do not match this guest account.'],
  unavailable: ['Couldn’t verify Square', 'Try again in a moment. If this continues, check the sandbox credentials and permissions.'],
};
const date = value => value ? new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z')) : '—';
const label = value => value ? value.replaceAll('_', ' ').toLowerCase().replace(/^./, x => x.toUpperCase()) : 'Unknown';
function render(data) {
  const connected = data.state === 'connected';
  byId('summary').hidden = !connected;
  const [title, explanation] = connected ?
    ['Subscription · ' + label(data.status), 'Square confirmed a monthly plan for this guest. Check the latest invoice below for payment status.'] :
    states[data.state] || states.unavailable;
  byId('status').textContent = title;
  byId('explanation').textContent = explanation;
  if (connected) {
    byId('rate').textContent = data.monthlyCents == null ? 'See plan' :
      new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(data.monthlyCents / 100);
    byId('method').textContent = data.autoPay ? 'Card on file' : 'Invoice';
    byId('start').textContent = date(data.start);
    byId('through').textContent = date(data.through);
    byId('invoice').textContent = data.invoice ? label(data.invoice.status) : 'None yet';
    byId('invoice-date').textContent = date(data.invoice?.date);
  }
  byId('checked').textContent = 'Last checked at ' + new Date().toLocaleTimeString();
}
async function refresh() {
  const current = ++generation;
  byId('refresh').disabled = true;
  byId('summary').hidden = true;
  byId('status').textContent = 'Checking Square…';
  byId('explanation').textContent = '';
  byId('checked').textContent = '';
  try {
    const data = await api('guest/billing');
    if (current === generation) render(data);
  } catch (error) {
    if (current !== generation) return;
    if ([401,403].includes(error.status)) return showLogin('Your test session ended. Sign in again.');
    render({state:'unavailable'});
  } finally {
    if (current === generation) byId('refresh').disabled = false;
  }
}
byId('refresh').onclick = refresh;
byId('logout').onclick = async () => {
  byId('logout').disabled = true;
  generation++;
  try {
    await api('guest/logout', {});
    showLogin();
    email.focus();
  } catch {
    byId('status').textContent = 'Sign-out could not be confirmed. Please try again.';
    byId('refresh').disabled = false;
  } finally {
    byId('logout').disabled = false;
  }
};
function enter({ user, token }) {
  if (user?.role === 'guest' && user.email === guest) {
    try { sessionStorage.removeItem(key); } catch {}
    byId('login-form').reset();
    byId('login').hidden = true;
    byId('dashboard').hidden = false;
    byId('guest-email').textContent = user.email;
    document.title = 'Test billing | Vincetigo';
    byId('guest-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
    refresh();
    return;
  }
  if (!token || !['resident','admin'].includes(user?.role)) throw Error('Invalid session');
  sessionStorage.setItem(key, token);
  const query = user.role === 'resident' && unit ? '?unit=' + unit : '';
  location.replace('/resident-portal/account.html' + query);
}
byId('login-form').onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  message();
  try {
    const data = await api('login', { email: email.value.trim(), password: password.value });
    password.value = '';
    enter(data);
  } catch (error) {
    message(error.status === 401 ? 'Check your email and password and try again.' :
      error.status === 429 ? 'Too many attempts. Wait a minute and try again.' :
      error.status === 403 ? 'Access is unavailable for this account.' : 'Sign-in is unavailable right now. Please try again or contact support.');
    password.focus();
  } finally {
    submit.disabled = false;
  }
};
async function restore() {
  let token;
  try { token = sessionStorage.getItem(key); } catch {}
  try {
    const {user} = await api('auth/me', null, token);
    enter({user,token});
  } catch {
    try { sessionStorage.removeItem(key); } catch {}
    submit.disabled = false;
    if (params.get('guest') === '1' && !email.value && !password.value) byId('use-guest').click();
  }
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
restore();
