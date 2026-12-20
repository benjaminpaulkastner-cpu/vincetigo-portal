import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { app, environment } from './runtime.mjs';
import { GUEST_EMAIL, readMonthlyBilling } from '../lib/square.mjs';

function setup() {
  const env = environment();
  const password = randomBytes(16).toString('hex');
  const salt = randomBytes(16);
  env.GUEST_PASSWORD_HASH = ['pbkdf2-sha256', 100000, salt.toString('base64url'),
    pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('base64url')].join('$');
  const api = (path, body, headers = {}) => app.request('https://vincetigo.com/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type':'application/json', Origin:'https://vincetigo.com', ...headers },
    body: body && JSON.stringify(body),
  }, env);
  const login = (p = password) => api('login', { email: GUEST_EMAIL.toUpperCase(), password:p });
  return { env, password, api, login };
}

test('guest credentials are checked on the Worker and cookies expire on sign-out', async () => {
  const { api, login, env } = setup();
  assert.equal((await login('wrong')).status, 401);
  assert.equal((await api('guest/billing')).status, 401);
  const response = await login();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.user.role, 'guest');
  assert.equal(result.token, undefined);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const cookie = response.headers.get('Set-Cookie');
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=3600']) assert.ok(cookie.includes(attribute));
  const auth = {Cookie: cookie.split(';')[0]};
  assert.equal((await (await api('auth/me', null, auth)).json()).user.email, GUEST_EMAIL);
  assert.deepEqual(await (await api('guest/billing', null, auth)).json(), {state:'unconfigured'});
  assert.equal((await api('admin/dispatch/tickets', null, auth)).status, 403);
  for (const path of ['checkout','create-checkout-session','charge-rent','set_access_token','admin/users']) {
    assert.equal((await api(path, {}, auth)).status, 403);
  }
  assert.equal(env.DB.prepare('SELECT count(*) AS n FROM users').first().n, 1);
  assert.equal((await api('guest/logout', {}, auth)).status, 200);
  assert.equal((await api('auth/me', null, auth)).status, 401);
  assert.equal((await api('guest/billing', null, auth)).status, 401);
});

test('cross-origin login, expired cookies, and disabled guest access are rejected', async () => {
  const {api, env, login, password} = setup();
  assert.equal((await api('login', { email:GUEST_EMAIL, password }, {Origin:'https://invalid.example'})).status, 403);
  const Cookie = (await login()).headers.get('Set-Cookie').split(';')[0];
  env.DB.prepare('UPDATE guest_sessions SET expires = 1').run();
  assert.equal((await api('guest/billing', null, {Cookie})).status, 401);
  env.GUEST_DISABLED = 'true';
  assert.equal((await login()).status, 403);
});

test('existing admins and residents still require verified identity and have separate permissions', async () => {
  const {env, api, password} = setup();
  const email = 'ben@vincetigo.com';
  assert.equal((await api('login', {email, password})).status, 401);
  const admin = await (await api('login', {email, password:env.ADMIN_INITIAL_PASSWORD})).json();
  assert.equal(admin.user.role, 'admin');
  const headers = { Authorization: 'Bearer ' + admin.token };
  assert.equal((await api('admin/dispatch/tickets',null,headers)).status,200);
  assert.equal((await api('admin/users',{email:GUEST_EMAIL,password},headers)).status,409);
  const account = {email:'unit@example.test',password};
  assert.equal((await api('admin/users',account,headers)).status,201);
  const { token } = await (await api('login', account)).json();
  const resident = { Authorization: 'Bearer ' + token };
  assert.equal((await (await api('auth/me',null,resident)).json()).user.role,'resident');
  assert.equal((await api('admin/dispatch/tickets',null,resident)).status,403);
  assert.equal((await api('guest/billing',null,resident)).status,401);
});

function records() {
  const phase = { cadence:'MONTHLY', pricing:{ type:'STATIC', price_money:{currency:'USD', amount:100} } };
  const customer = { id:'customer1', email_address:GUEST_EMAIL };
  const subscription = {
    id:'sub1', customer_id:'customer1', plan_variation_id:'plan1', status:'ACTIVE',
    card_id:'private-card', invoice_ids:['latest','older'], start_date:'2026-11-01', charged_through_date:'2026-12-31',
  };
  const invoice = {id:'latest', subscription_id:'sub1', status:'PAID', created_at:'2026-12-01T13:02:01Z'};
  const routes = {
    '/customers/search': {customers:[customer]}, '/subscriptions/search': {subscriptions:[subscription]},
    '/subscriptions/sub1': {subscription}, '/customers/customer1': {customer},
    '/catalog/object/plan1': {object:{id:'plan1', subscription_plan_variation_data:{phases:[phase]}}},
    '/invoices/latest': {invoice},
  };
  const request = async (url, options) => {
    assert.equal(new URL(url).origin,'https://connect.squareupsandbox.com');
    const path = new URL(url).pathname.slice(3);
    assert.ok(Object.hasOwn(routes, path));
    assert.equal(options.method, path.endsWith('/search') ? 'POST' : 'GET');
    assert.equal(options.headers.Authorization, 'Bearer sandbox-fixture');
    if (path === '/customers/search') assert.deepEqual(JSON.parse(options.body).query.filter, {email_address:{exact:GUEST_EMAIL}});
    if (path === '/subscriptions/search') assert.deepEqual(JSON.parse(options.body).query.filter, {customer_ids:['customer1']});
    return Response.json(routes[path]);
  };
  const read = (id) => readMonthlyBilling({ SQUARE_SANDBOX_ACCESS_TOKEN:'sandbox-fixture', SQUARE_SANDBOX_SUBSCRIPTION_ID:id },request);
  return {routes, phase, customer, subscription, invoice, read};
}
test('monthly Square fixture checks account, cadence and newest invoice without returning identifiers', async () => {
  const {read,invoice,subscription} = records();
  const expected = {
    state:'connected',status:'ACTIVE',monthlyCents:100,autoPay:true,start:'2026-11-01',through:'2026-12-31',
    invoice:{status:'PAID',date:'2026-12-01'},
  };
  assert.deepEqual(await read(), expected);
  assert.deepEqual(await read('sub1'), expected);
  invoice.status = 'UNPAID';
  assert.equal((await read()).invoice.status,'UNPAID');
  subscription.invoice_ids = [];
  assert.equal((await read()).invoice,null);
});
test('ambiguous, absent, mismatched and non-monthly Square records never appear as connected', async () => {
  const {routes,phase,customer,invoice,read} = records();
  phase.cadence = 'WEEKLY';
  assert.equal((await read()).state, 'not-monthly');
  phase.cadence = 'MONTHLY';
  invoice.subscription_id = 'other';
  assert.equal((await read()).state, 'mismatch');
  customer.email_address = 'someone@example.test';
  assert.equal((await read('sub1')).state, 'mismatch');
  customer.email_address = GUEST_EMAIL;
  routes['/subscriptions/search'].cursor = 'more';
  assert.equal((await read()).state, 'ambiguous');
  routes['/subscriptions/search'] = {};
  assert.equal((await read()).state, 'no-subscription');
  routes['/customers/search'] = {};
  assert.equal((await read()).state, 'no-customer');
});

test('main public pages have content, direct navigation and all assets locally', () => {
  const home = readFileSync('index.html','utf8');
  assert.match(home, /<h1[^>]*>At home in/);
  assert.doesNotMatch(home, /refresh|location\.replace/);
  assert.match(home, /href="\/resident-portal\/"/);
  for (const file of ['index.html','resident-portal/index.html','resident-portal/account.html','privacy.html','terms.html']) {
    const html = readFileSync(file,'utf8');
    assert.doesNotMatch(html, /<script[^>]+src="https?:/);
    for (const [,path] of html.matchAll(/(?:src|href)="\/([^"#?]*)/g)) {
      if (path) assert.ok(existsSync(path), path);
    }
  }
  assert.doesNotMatch(readFileSync('resident-portal/index.html', 'utf8'),/buy\.stripe|payments\.js|value="[^"]+" type="password"/);
});
