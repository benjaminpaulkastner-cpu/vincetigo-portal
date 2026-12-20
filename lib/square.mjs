// A read-only connection. There is deliberately no production host or create/charge API.
export const GUEST_EMAIL = 'resident@vincetigo.com';
const endpoint = 'https://connect.squareupsandbox.com/v2';
const pathId = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9:_-]{1,192}$/.test(value)) throw Error('Invalid Square ID');
  return encodeURIComponent(value);
};

export async function readMonthlyBilling(env, request = fetch) {
  if (!env.SQUARE_SANDBOX_ACCESS_TOKEN) return { state: 'unconfigured' };

  async function square(path, search) {
    const response = await request(endpoint + path, {
      method: search ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + env.SQUARE_SANDBOX_ACCESS_TOKEN,
        'Square-Version': '2026-12-16',
        'Content-Type': 'application/json',
      },
      body: search && JSON.stringify(search),
      signal: AbortSignal.timeout(6500),
      redirect: 'manual',
    });
    if (!response.ok) throw Error('Square unavailable');
    const body = await response.json();
    if (body.errors?.length) throw Error('Square rejected the request');
    return body;
  }

  let subscription;
  if (env.SQUARE_SANDBOX_SUBSCRIPTION_ID) {
    const { subscription: pinned } = await square('/subscriptions/' + pathId(env.SQUARE_SANDBOX_SUBSCRIPTION_ID));
    if (pinned?.id !== env.SQUARE_SANDBOX_SUBSCRIPTION_ID) throw Error('Unexpected subscription');
    const { customer } = await square('/customers/' + pathId(pinned.customer_id));
    if (customer?.id !== pinned.customer_id || customer?.email_address?.toLowerCase() !== GUEST_EMAIL) {
      return { state: 'mismatch' };
    }
    subscription = pinned;
  } else {
    const list = await square('/customers/search', {
      query: { filter: { email_address: { exact: GUEST_EMAIL } } }, limit: 2,
    });
    if (list.cursor || list.customers?.length > 1) return { state: 'ambiguous' };
    const person = list.customers?.[0];
    if (!person) return { state: 'no-customer' };
    if (!person.id || person.email_address?.toLowerCase() !== GUEST_EMAIL) return { state: 'mismatch' };
    const plans = await square('/subscriptions/search', {
      query: { filter: { customer_ids: [person.id] } }, limit: 2,
    });
    if (plans.cursor || plans.subscriptions?.length > 1) return { state: 'ambiguous' };
    subscription = plans.subscriptions?.[0];
    if (!subscription) return { state: 'no-subscription' };
    if (subscription.customer_id !== person.id) return { state: 'mismatch' };
  }

  const { object } = await square('/catalog/object/' + pathId(subscription.plan_variation_id));
  const phases = object?.subscription_plan_variation_data?.phases;
  if (object?.id !== subscription.plan_variation_id || !phases?.length ||
      !phases.every(phase => phase.cadence === 'MONTHLY')) return { state: 'not-monthly' };
  const phase = phases[0];
  const fee = subscription.price_override_money ||
    (phases.length === 1 && (phase.pricing?.price_money || phase.recurring_price_money));
  const result = {
    state: 'connected',
    status: subscription.status,
    monthlyCents: fee?.currency === 'USD' && Number.isSafeInteger(fee.amount) ? fee.amount : null,
    autoPay: Boolean(subscription.card_id),
    start: subscription.start_date,
    through: subscription.charged_through_date || null,
    invoice: null,
  };
  const latest = subscription.invoice_ids?.[0];
  if (latest) {
    const { invoice } = await square('/invoices/' + pathId(latest));
    if (invoice?.id !== latest || invoice.subscription_id !== subscription.id ||
        (invoice.primary_recipient?.customer_id && invoice.primary_recipient.customer_id !== subscription.customer_id)) {
      return { state: 'mismatch' };
    }
    result.invoice = { status: invoice.status, date: invoice.created_at?.slice(0, 10) };
  }
  return result;
}
