/* PreCode demo: seed data. Everything here is sample content for the static demo. */
window.PC_SEED = function () {
  const now = Date.now();
  const m = 60e3, h = 60 * m, d = 24 * h;
  const day = (n) => { const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() + n); return t.getTime(); };
  let sid = 0;
  const id = () => 's' + (++sid).toString(36) + Math.random().toString(36).slice(2, 6);

  const users = [
    { id: 'ak', name: 'Aarav K.', initials: 'AK', role: 'Developer', cap: 5 },
    { id: 'ns', name: 'Neha S.', initials: 'NS', role: 'Lead/Reviewer', cap: 6 },
    { id: 'mr', name: 'Meera R.', initials: 'MR', role: 'Developer', cap: 5 },
    { id: 'rd', name: 'Rohan D.', initials: 'RD', role: 'Developer', cap: 5 },
    { id: 'jp', name: 'Jia P.', initials: 'JP', role: 'Admin', cap: 4 },
    { id: 'lm', name: 'Lina M.', initials: 'LM', role: 'Lead/Reviewer', cap: 5 },
    { id: 'pv', name: 'Priya V.', initials: 'PV', role: 'Developer', cap: 5 },
    { id: 'dk', name: 'Dev K.', initials: 'DK', role: 'Developer', cap: 4 },
    { id: 'sl', name: 'Sam L.', initials: 'SL', role: 'Guest', cap: 2 }
  ];
  const N = (u) => (users.find((x) => x.id === u) || { name: u }).name;

  /* Four dummy client engagements. Each has two leads/reviewers and its own developers. */
  const projects = [
    { id: 'flipkart', name: 'Delivery Tracker', client: 'Flipkart', team: 'flipkart', lead: 'ns', leads: ['ns', 'jp'], status: 'on', milestone: { name: 'Pilot in 3 cities', due: day(12) }, repos: ['delivery-web', 'delivery-api'], desc: 'Live order tracking for customers: courier position on a map, delivery slots, OTP handover and re-attempts.' },
    { id: 'zomato', name: 'Rider Onboarding App', client: 'Zomato', team: 'zomato', lead: 'lm', leads: ['lm', 'ns'], status: 'risk', milestone: { name: 'Beta with 500 riders', due: day(6) }, repos: ['rider-app', 'rider-api'], desc: 'Mobile sign-up, document upload, KYC and shift scheduling for new delivery riders.' },
    { id: 'paytm', name: 'UPI Checkout SDK', client: 'Paytm', team: 'paytm', lead: 'jp', leads: ['jp', 'lm'], status: 'on', milestone: { name: 'SDK 2.0 release', due: day(9) }, repos: ['checkout-sdk', 'payments-api'], desc: 'Drop-in UPI payment sheet for merchant apps, with retries, refunds and receipts.' },
    { id: 'hdfc', name: 'Policy Renewal Portal', client: 'HDFC Life', team: 'hdfc', lead: 'ns', leads: ['ns', 'lm'], status: 'on', milestone: { name: 'Renewal season launch', due: day(18) }, repos: ['renewals-web', 'policy-api'], desc: 'Self-serve renewals: reminders, premium calculator, autopay mandates and policy documents.' }
  ];

  const teams = [
    { id: 'flipkart', name: 'Flipkart squad', members: ['ns', 'jp', 'ak'] },
    { id: 'zomato', name: 'Zomato squad', members: ['lm', 'ns', 'mr'] },
    { id: 'paytm', name: 'Paytm squad', members: ['jp', 'lm', 'rd'] },
    { id: 'hdfc', name: 'HDFC Life squad', members: ['ns', 'lm', 'pv', 'dk', 'sl'] }
  ];

  /* Solution sections. t: text | checklist | callout | code | diagram | media */
  const S = (t, title, o = {}) => Object.assign({ id: id(), t, title, v: '', notes: [] }, o);
  const todo = (...xs) => xs.map((x) => (typeof x === 'string' ? { id: id(), text: x, done: false } : { id: id(), text: x[0], done: x[1] }));
  const note = (kind, by, at, text, o = {}) => Object.assign({ id: id(), kind, by, at, text, resolved: false, replies: [] }, o);
  const ev = (at, by, text, kind) => ({ at, by, kind, text: `${N(by)} ${text}` });
  const T = (o) => Object.assign({ labels: [], repos: [], files: [], comments: [], activity: [], solution: { blocks: [], savedAt: null }, branch: null }, o);

  const tasks = [
    /* ---- Flipkart · Delivery Tracker ---- */
    T({ id: 'PRE-151', title: 'Live map for out-for-delivery orders', project: 'flipkart', creator: 'ns', assignee: 'ak', reviewer: 'ns', status: 'open', due: day(4), created: now - 26 * h,
      desc: 'Show the courier position on a map with an ETA that refreshes every 30 seconds. Propose the polling approach and what happens when the courier goes offline.',
      labels: ['agent-ready'], repos: ['delivery-web', 'delivery-api'], files: ['delivery-web/src/map/CourierMap.tsx', 'delivery-api/src/tracking/position.ts'],
      comments: [{ by: 'ns', at: now - 25 * h, text: 'Flipkart wants the map to feel live but they will not pay for websockets in the pilot. Polling is fine.' }],
      activity: [ev(now - 26 * h, 'ns', 'created the task', 'created'), ev(now - 26 * h, 'ns', 'assigned Aarav K.', 'assign'), ev(now - 26 * h, 'ns', 'added the label agent-ready', 'label')] }),

    T({ id: 'PRE-147', title: 'Delivery OTP check at the doorstep', project: 'flipkart', creator: 'jp', assignee: 'ak', reviewer: 'ns', status: 'changes', due: day(2), created: now - 3 * d,
      desc: 'Couriers hand over parcels without any proof today. Customers should get a one-time code that the courier enters on delivery.',
      labels: ['security'], repos: ['delivery-api'], files: ['delivery-api/src/otp/verify.ts'],
      solution: { savedAt: now - 20 * h, submittedAt: now - 20 * h, blocks: [
        S('text', 'OTP model', { v: 'Send a 4-digit OTP by SMS when the courier is within 500 m of the address. The courier app sends the code back and the API checks it against the order.',
          notes: [
            note('question', 'ns', now - 5 * h, 'Why 500 m and not at dispatch? Customers told Flipkart the SMS arrived hours before the courier and they lost it.'),
            note('suggestion', 'ns', now - 5 * h + 60e3, 'Send it on arrival, expire it quickly and cap the retries.', { proposed: 'Send a 4-digit OTP by SMS when the courier taps Arrived. The code expires after 10 minutes and allows 3 wrong attempts. After that the courier can request a fresh code once.' })
          ] }),
        S('code', 'OTP check', { lang: 'ts', v: 'export async function verifyOtp(orderId: string, code: string) {\n  const otp = await otps.latest(orderId);\n  if (!otp || otp.expiresAt < Date.now()) throw new ApiError(410, "code expired");\n  if (otp.code !== code) throw new ApiError(401, "wrong code");\n  return orders.markDelivered(orderId);\n}' }),
        S('checklist', 'Acceptance criteria', { todos: todo('Customer receives the SMS on arrival', 'Wrong code three times locks the order for the courier', 'Audit entry for every send and check') })
      ] },
      comments: [{ by: 'ns', at: now - 5 * h + 2 * 60e3, text: 'Left a question and a suggestion on OTP model. @Aarav can you also add a diagram of the OTP lifecycle?' },
        { by: 'jp', at: now - 4 * h, text: 'Agree with sending on arrival. Flipkart ops asked for a fallback for customers without a phone signal too.' }],
      activity: [ev(now - 3 * d, 'jp', 'created the task', 'created'), ev(now - 3 * d, 'jp', 'assigned Aarav K.', 'assign'), ev(now - 20 * h, 'ak', 'submitted the solution for review', 'submit'), ev(now - 5 * h, 'ns', 'asked a question on “OTP model”', 'question'), ev(now - 5 * h + 60e3, 'ns', 'suggested a change on “OTP model”', 'suggest'), ev(now - 5 * h + 3 * 60e3, 'ns', 'requested changes', 'changes')] }),

    T({ id: 'PRE-139', title: 'Two-hour delivery slot picker', project: 'flipkart', creator: 'ns', assignee: 'ak', reviewer: 'ns', status: 'submitted', due: day(5), created: now - 5 * d,
      desc: 'Let customers pick a two-hour window for delivery at checkout and change it once from the tracking page.',
      labels: ['checkout'], repos: ['delivery-web'],
      solution: { savedAt: now - 7 * h, submittedAt: now - 7 * h, blocks: [
        S('text', 'Slots', { v: 'Show the next three days as chips and four two-hour windows per day. Windows that the hub cannot serve are disabled with a reason on hover.' }),
        S('diagram', 'Slot change flow', { caption: 'Slot change flow', v: '*pick slot -> check hub capacity\ncheck hub capacity -> confirm slot\ncheck hub capacity -> suggest next slot\nconfirm slot -> notify courier' }),
        S('callout', 'Copy', { tone: 'note', v: 'Say "Between 2 and 4 pm", never "14:00-16:00". Customers read the second form as a precise time.' })
      ] },
      activity: [ev(now - 5 * d, 'ns', 'created the task', 'created'), ev(now - 7 * h, 'ak', 'submitted the solution for review', 'submit')] }),

    T({ id: 'PRE-133', title: 'Re-attempt flow for failed deliveries', project: 'flipkart', creator: 'jp', assignee: 'ak', reviewer: 'ns', status: 'approved', approvedBy: 'ns', approvedAt: now - 9 * h, due: day(1), created: now - 6 * d,
      desc: 'A failed delivery currently ends the order. Offer the customer a re-attempt with a new slot, and return the parcel after three failures.',
      labels: ['agent-ready'], repos: ['delivery-api', 'delivery-web'], files: ['delivery-api/src/orders/reattempt.ts', 'delivery-web/src/orders/ReattemptSheet.tsx'],
      solution: { savedAt: now - 30 * h, submittedAt: now - 30 * h, blocks: [
        S('text', 'Approach', { v: 'After a failed delivery, notify the customer and offer up to two re-attempts with a new slot. Keep the attempt count on the order, not on the delivery.',
          notes: [note('question', 'ns', now - 28 * h, 'Should the attempt count reset if the customer changes the address?', { resolved: true, replies: [{ by: 'ak', at: now - 27 * h, text: 'Yes, a new address starts again at attempt 0. Added it to Acceptance.' }] })] }),
        S('diagram', 'Order states', { caption: 'Order states', v: '*out for delivery -> delivered\nout for delivery -> failed\nfailed -> re-attempt booked\nre-attempt booked -> out for delivery\nfailed -> returning to hub' }),
        S('checklist', 'Acceptance', { todos: todo('Customer is notified within a minute of a failed attempt', 'Two re-attempts can be booked from the tracking page', 'Order is returned to the hub after three failed attempts', 'A new address resets the attempt count to 0') }),
        S('callout', 'Constraint', { tone: 'warning', v: 'Do not change the public `Order` response shape. The seller dashboards depend on it.' }),
        S('code', 'Reference implementation', { lang: 'ts', v: 'const MAX_ATTEMPTS = 3;\n\nexport function nextAction(order: Order): "reattempt" | "return" {\n  return order.attempts >= MAX_ATTEMPTS ? "return" : "reattempt";\n}' })
      ] },
      comments: [{ by: 'ns', at: now - 9 * h, text: 'Clear and small. Approving. Agents can take it from here.' }],
      activity: [ev(now - 6 * d, 'jp', 'created the task', 'created'), ev(now - 30 * h, 'ak', 'submitted the solution for review', 'submit'), ev(now - 28 * h, 'ns', 'asked a question on “Approach”', 'question'), ev(now - 27 * h, 'ak', 'resolved a question on “Approach”', 'resolve'), ev(now - 9 * h, 'ns', 'approved the solution. It is ready for agents.', 'approve')] }),

    T({ id: 'PRE-148', title: 'Delay alerts by SMS and push', project: 'flipkart', creator: 'ns', assignee: 'ak', reviewer: 'ns', status: 'draft', due: day(7), created: now - 2 * d,
      desc: 'Tell the customer as soon as the ETA slips by more than 30 minutes.',
      repos: ['delivery-api'],
      solution: { savedAt: now - 3 * h, blocks: [S('text', 'Approach', { v: 'Compare the new ETA with the promised window on every position update and send one alert per delay, never more.' })] },
      activity: [ev(now - 2 * d, 'ns', 'created the task', 'created'), ev(now - 3 * h, 'ak', 'edited the solution', 'edit')] }),

    T({ id: 'PRE-125', title: 'Delivery status timeline on the order page', project: 'flipkart', creator: 'jp', assignee: 'ak', reviewer: 'ns', status: 'done', approvedBy: 'ns', approvedAt: now - 5 * d, due: day(-2), created: now - 12 * d,
      desc: 'Show every status change with a time, from packed to delivered.',
      repos: ['delivery-web'],
      solution: { savedAt: now - 6 * d, submittedAt: now - 6 * d, blocks: [S('text', 'Approach', { v: 'Append-only `order_events` table; show the last 20 events as a vertical timeline.' })] },
      activity: [{ at: now - 2 * d, kind: 'done', text: 'Claude Code marked the task done. PR delivery-web#897 merged.' }] }),

    /* ---- Zomato · Rider Onboarding App ---- */
    T({ id: 'PRE-142', title: 'Resume rider sign-up after losing connection', project: 'zomato', creator: 'lm', assignee: 'mr', reviewer: 'lm', status: 'submitted', due: day(3), created: now - 4 * d,
      desc: 'Riders sign up on patchy mobile data. If the connection drops mid-way, the form must not lose what they entered.',
      repos: ['rider-app'], files: ['rider-app/src/signup/draft.ts'],
      solution: { savedAt: now - 2 * h, submittedAt: now - 2 * h, blocks: [
        S('text', 'Context', { v: 'Save each step of the form to the device as soon as it is valid. On reopening the app, resume at the first incomplete step.' }),
        S('text', 'Upload rule', { v: 'Documents upload in the background with a retry. The step is marked done only once the server confirms the file, never when the photo is taken.',
          notes: [note('question', 'lm', now - 90 * m, 'What does the rider see if the upload keeps failing for an hour?', { replies: [{ by: 'mr', at: now - 70 * m, text: 'A banner on the Documents step with a Retry now button. I can add it to Edge cases.' }] })] }),
        S('diagram', 'Resume flow', { caption: 'Resume flow', v: '*open app -> find saved draft\nfind saved draft -> resume at step\nfind saved draft -> start fresh\nresume at step -> retry pending uploads' }),
        S('callout', 'Out of scope', { tone: 'note', v: 'Signing up on two devices at once. A draft belongs to one phone number and one device.' }),
        S('checklist', 'Edge cases', { todos: todo('Photo taken, app killed before upload finished', 'Phone number changed mid-way', 'Storage is full') }),
        S('media', 'Mockups', { items: [{ name: 'resume-banner.png' }, { name: 'documents-step.png' }] })
      ] },
      comments: [{ by: 'mr', at: now - 2 * h, text: '@Lina ready for review. The diagram covers the resume path only.' }],
      activity: [ev(now - 4 * d, 'lm', 'created the task', 'created'), ev(now - 4 * d, 'lm', 'assigned Meera R.', 'assign'), ev(now - 2 * h - 5 * m, 'mr', 'edited the solution', 'edit'), ev(now - 2 * h, 'mr', 'submitted the solution for review', 'submit'), ev(now - 90 * m, 'lm', 'asked a question on “Upload rule”', 'question')] }),

    T({ id: 'PRE-136', title: 'Paginate the nearby orders list', project: 'zomato', creator: 'ns', assignee: 'mr', reviewer: 'ns', status: 'inprogress', approvedBy: 'ns', approvedAt: now - 3 * d, due: day(0), created: now - 9 * d,
      desc: 'The list loads every open order in a 10 km radius and freezes older phones. Load it in pages as the rider scrolls.',
      repos: ['rider-api'], branch: 'pre-136-paginate-nearby-orders', files: ['rider-api/src/orders/nearby.ts'],
      solution: { savedAt: now - 4 * d, submittedAt: now - 4 * d, blocks: [
        S('text', 'API change', { v: 'Add a `cursor` argument to `GET /orders/nearby`. Return at most 15 orders per page, nearest first. Restaurant photos are returned as URLs, never inline bytes.' }),
        S('checklist', 'Done when', { todos: todo(['Cursor argument documented in the API reference', true], 'Load test with 400 open orders', 'List scrolls at 60 fps on a 3 GB phone') })
      ] },
      drift: [{ id: 'dr1', kind: 'drift', ref: 'task', by: 'mr', at: now - 20 * h, status: 'open', text: 'Pages are 20 orders, not 15. The 15 we planned left a visible gap on tablets in the test hub.' }, { id: 'dr2', kind: 'note', ref: 'prompt', by: 'mr', at: now - 18 * h, status: 'open', text: 'The agent asked for the cursor format. I told it to use the order id plus distance, base64 encoded.' }],
      activity: [ev(now - 3 * d, 'ns', 'approved the solution', 'approve'), { at: now - 2 * d, kind: 'start', text: 'Claude Code started the task for Meera R. on pre-136-paginate-nearby-orders' }] }),

    T({ id: 'PRE-153', title: 'Shift scheduling for part-time riders', project: 'zomato', creator: 'lm', assignee: 'mr', reviewer: 'lm', status: 'open', due: day(9), created: now - 40 * m,
      desc: 'Part-time riders pick weekly shifts in a fixed set of zones. Hubs cap how many riders each shift can take.',
      repos: ['rider-app'],
      activity: [ev(now - 40 * m, 'lm', 'created the task', 'created'), ev(now - 40 * m, 'lm', 'assigned Meera R.', 'assign')] }),

    T({ id: 'PRE-161', title: 'Earnings summary screen', project: 'zomato', creator: 'lm', assignee: 'mr', reviewer: 'lm', status: 'draft', due: day(8), created: now - 3 * d,
      desc: 'Riders want to see today, this week and pending payouts on one screen.',
      repos: ['rider-app'],
      solution: { savedAt: now - 1 * d, blocks: [S('text', 'Approach', { v: 'Three cards on top, a list of completed orders below. Amounts come from the payouts API and are cached for 5 minutes.' })] },
      activity: [ev(now - 3 * d, 'lm', 'created the task', 'created'), ev(now - 1 * d, 'mr', 'edited the solution', 'edit')] }),

    T({ id: 'PRE-162', title: 'Payout status notifications', project: 'zomato', creator: 'ns', assignee: 'mr', reviewer: 'ns', status: 'approved', approvedBy: 'ns', approvedAt: now - 20 * h, due: day(5), created: now - 4 * d,
      desc: 'Tell riders when a payout is initiated, paid or failed.',
      labels: ['agent-ready'], repos: ['rider-app', 'rider-api'],
      solution: { savedAt: now - 2 * d, submittedAt: now - 2 * d, blocks: [S('text', 'Approach', { v: 'Send one push per payout state change. Failed payouts open the bank details screen with the failure reason on top.' }), S('checklist', 'Acceptance', { todos: todo('Push on initiated, paid and failed', 'Failed payout deep-links to bank details', 'No push for a payout the rider already opened') })] },
      activity: [ev(now - 4 * d, 'ns', 'created the task', 'created'), ev(now - 20 * h, 'ns', 'approved the solution. It is ready for agents.', 'approve')] }),

    T({ id: 'PRE-163', title: 'Sign in with phone number and OTP', project: 'zomato', creator: 'lm', assignee: 'mr', reviewer: 'lm', status: 'done', approvedBy: 'lm', approvedAt: now - 8 * d, due: day(-3), created: now - 14 * d,
      desc: 'Riders sign in with their phone number and a one-time code.',
      repos: ['rider-app'],
      solution: { savedAt: now - 9 * d, submittedAt: now - 9 * d, blocks: [S('text', 'Approach', { v: 'Six-digit code, valid for 5 minutes, auto-read from SMS on Android.' })] },
      activity: [{ at: now - 4 * d, kind: 'done', text: 'Claude Code marked the task done.' }] }),

    /* ---- Paytm · UPI Checkout SDK ---- */
    T({ id: 'PRE-129', title: 'Rate limit payment status polling', project: 'paytm', creator: 'jp', assignee: 'rd', reviewer: 'jp', status: 'approved', approvedBy: 'jp', approvedAt: now - 28 * h, due: day(6), created: now - 8 * d,
      desc: 'Merchant apps poll the status endpoint every second during a payment. Rate-limit per merchant and queue the overflow.',
      repos: ['payments-api'], files: ['payments-api/src/status/limiter.ts'],
      solution: { savedAt: now - 2 * d, submittedAt: now - 2 * d, blocks: [
        S('text', 'Approach', { v: 'Token bucket per merchant id: 50 requests per 10 seconds. Overflow gets a `429` with a `Retry-After` header and the SDK backs off automatically.' }),
        S('diagram', 'Polling path', { caption: 'Polling path', v: '*sdk poll -> limiter\nlimiter -> status handler\nlimiter -> 429 retry-after\n429 retry-after -> sdk poll' })
      ] },
      activity: [ev(now - 8 * d, 'jp', 'created the task', 'created'), ev(now - 28 * h, 'jp', 'approved the solution. It is ready for agents.', 'approve')] }),

    T({ id: 'PRE-164', title: 'Retry failed UPI collect requests', project: 'paytm', creator: 'jp', assignee: 'rd', reviewer: 'jp', status: 'approved', approvedBy: 'jp', approvedAt: now - 30 * h, due: day(2), created: now - 5 * d,
      desc: 'A collect request that times out should be retried once without charging the customer twice.',
      labels: ['agent-ready'], repos: ['checkout-sdk', 'payments-api'],
      solution: { savedAt: now - 3 * d, submittedAt: now - 3 * d, blocks: [
        S('text', 'Approach', { v: 'Retry once after 20 seconds using the same idempotency key. If the first request later succeeds, the retry returns that result instead of a new charge.' }),
        S('callout', 'Constraint', { tone: 'warning', v: 'Never create a second charge. If the status is unknown, show "Checking payment" and poll, do not retry.' }),
        S('checklist', 'Acceptance', { todos: todo('Same idempotency key on the retry', 'Unknown status shows Checking payment', 'Support can see both attempts in the dashboard') })
      ] },
      activity: [ev(now - 5 * d, 'jp', 'created the task', 'created'), ev(now - 30 * h, 'jp', 'approved the solution. It is ready for agents.', 'approve')] }),

    T({ id: 'PRE-165', title: 'Saved UPI IDs picker', project: 'paytm', creator: 'lm', assignee: 'rd', reviewer: 'lm', status: 'changes', due: day(1), created: now - 4 * d,
      desc: 'Show previously used UPI IDs on the payment sheet so repeat customers pay in one tap.',
      repos: ['checkout-sdk'],
      solution: { savedAt: now - 1 * d, submittedAt: now - 1 * d, blocks: [S('text', 'Layout', { v: 'A list of up to three saved IDs above the "Pay with another UPI ID" field. Mask all but the first two characters.' })] },
      comments: [{ by: 'lm', at: now - 6 * h, text: 'Where are the IDs stored? Merchants must not be able to read them across apps.' }],
      activity: [ev(now - 4 * d, 'lm', 'created the task', 'created'), ev(now - 1 * d, 'rd', 'submitted the solution for review', 'submit'), ev(now - 6 * h, 'lm', 'requested changes', 'changes')] }),

    T({ id: 'PRE-166', title: 'Receipt PDF after payment', project: 'paytm', creator: 'jp', assignee: 'rd', reviewer: 'jp', status: 'open', due: day(6), created: now - 1 * d,
      desc: 'Merchants want a receipt the customer can download from the success screen.',
      repos: ['checkout-sdk'],
      activity: [ev(now - 1 * d, 'jp', 'created the task', 'created'), ev(now - 1 * d, 'jp', 'assigned Rohan D.', 'assign')] }),

    T({ id: 'PRE-167', title: 'Refund status tracker', project: 'paytm', creator: 'jp', assignee: 'rd', reviewer: 'jp', status: 'inprogress', approvedBy: 'jp', approvedAt: now - 2 * d, due: day(0), created: now - 7 * d,
      desc: 'Customers ask where their refund is. Show the stages and the expected date.',
      repos: ['checkout-sdk'], branch: 'pre-167-refund-status-tracker',
      solution: { savedAt: now - 3 * d, submittedAt: now - 3 * d, blocks: [S('text', 'Approach', { v: 'Four stages: requested, sent to bank, credited, failed. The expected date comes from the bank code table.' })] },
      activity: [ev(now - 2 * d, 'jp', 'approved the solution', 'approve'), { at: now - 1 * d, kind: 'start', text: 'Cursor started the task for Rohan D. on pre-167-refund-status-tracker' }] }),

    T({ id: 'PRE-168', title: 'Payment success animation', project: 'paytm', creator: 'lm', assignee: 'rd', reviewer: 'lm', status: 'done', approvedBy: 'lm', approvedAt: now - 6 * d, due: day(-2), created: now - 10 * d,
      desc: 'A short confirmation animation that respects reduced motion.',
      repos: ['checkout-sdk'],
      solution: { savedAt: now - 7 * d, submittedAt: now - 7 * d, blocks: [S('text', 'Approach', { v: 'A 600 ms tick drawn with a vector animation. With reduced motion on, show the final frame only.' })] },
      activity: [{ at: now - 3 * d, kind: 'done', text: 'Cursor marked the task done.' }] }),

    /* ---- HDFC Life · Policy Renewal Portal ---- */
    T({ id: 'PRE-169', title: 'Renewal reminder schedule', project: 'hdfc', creator: 'ns', assignee: 'pv', reviewer: 'ns', status: 'submitted', due: day(5), created: now - 5 * d,
      desc: 'Remind policyholders before their policy lapses, on the channel they prefer.',
      labels: ['notifications'], repos: ['policy-api'],
      solution: { savedAt: now - 6 * h, submittedAt: now - 6 * h, blocks: [
        S('text', 'Schedule', { v: 'Send reminders 30, 15 and 3 days before expiry at 10:00 in the customer timezone, by SMS or email depending on the saved preference.' }),
        S('diagram', 'Reminder pipeline', { caption: 'Reminder pipeline', v: '*daily 10:00 -> find expiring policies\nfind expiring policies -> skip renewed\nskip renewed -> pick channel\npick channel -> send reminder' }),
        S('callout', 'Compliance', { tone: 'warning', v: 'Never send a reminder to a customer who opted out. Check the opt-out list at send time, not at schedule time.' })
      ] },
      activity: [ev(now - 5 * d, 'ns', 'created the task', 'created'), ev(now - 6 * h, 'pv', 'submitted the solution for review', 'submit')] }),

    T({ id: 'PRE-170', title: 'Premium calculator with add-ons', project: 'hdfc', creator: 'lm', assignee: 'pv', reviewer: 'lm', status: 'approved', approvedBy: 'lm', approvedAt: now - 14 * h, due: day(4), created: now - 4 * d,
      desc: 'Show the renewal premium and let the customer add or remove riders to see the new total.',
      labels: ['agent-ready'], repos: ['renewals-web'],
      solution: { savedAt: now - 2 * d, submittedAt: now - 2 * d, blocks: [
        S('text', 'Layout', { v: 'Base premium on top, one row per add-on with a toggle, and a sticky total at the bottom with the tax breakdown on tap.' }),
        S('checklist', 'Acceptance', { todos: todo('Total updates as each add-on is toggled', 'Amounts are in rupees with Indian digit grouping', 'Tax breakdown opens in a bottom sheet'), }),
        S('callout', 'Constraint', { tone: 'warning', v: 'Premium comes from the policy API only. Never compute it in the browser.' })
      ] },
      activity: [ev(now - 4 * d, 'lm', 'created the task', 'created'), ev(now - 14 * h, 'lm', 'approved the solution. It is ready for agents.', 'approve')] }),

    T({ id: 'PRE-171', title: 'Download the policy document', project: 'hdfc', creator: 'ns', assignee: 'dk', reviewer: 'ns', status: 'open', due: day(10), created: now - 1 * d,
      desc: 'Policyholders should get the latest policy PDF after renewal, and be able to re-download it later.',
      repos: ['renewals-web'],
      activity: [ev(now - 1 * d, 'ns', 'created the task', 'created'), ev(now - 1 * d, 'ns', 'assigned Dev K.', 'assign')] }),

    T({ id: 'PRE-172', title: 'Edit nominee details', project: 'hdfc', creator: 'ns', assignee: 'dk', reviewer: 'ns', status: 'draft', due: day(12), created: now - 3 * d,
      desc: 'Let policyholders change their nominee with an OTP check and a confirmation email.',
      repos: ['renewals-web', 'policy-api'],
      solution: { savedAt: now - 1 * d, blocks: [S('text', 'Approach', { v: 'Two steps: edit the form, then confirm with an OTP. The old nominee stays on record until the OTP passes.' })] },
      activity: [ev(now - 3 * d, 'ns', 'created the task', 'created'), ev(now - 1 * d, 'dk', 'edited the solution', 'edit')] }),

    T({ id: 'PRE-173', title: 'Autopay mandate setup', project: 'hdfc', creator: 'lm', assignee: 'pv', reviewer: 'lm', status: 'inprogress', approvedBy: 'lm', approvedAt: now - 3 * d, due: day(3), created: now - 8 * d,
      desc: 'Customers can set up an e-mandate so the premium is debited on the due date.',
      repos: ['renewals-web'], branch: 'pre-173-autopay-mandate-setup',
      solution: { savedAt: now - 4 * d, submittedAt: now - 4 * d, blocks: [S('text', 'Approach', { v: 'Four steps: choose the bank, confirm the amount cap, authorise with the bank, see the confirmation. Each step can be resumed.' })] },
      activity: [ev(now - 3 * d, 'lm', 'approved the solution', 'approve'), { at: now - 2 * d, kind: 'start', text: 'Claude Code started the task for Priya V. on pre-173-autopay-mandate-setup' }] }),

    T({ id: 'PRE-174', title: 'Sign in with policy number and date of birth', project: 'hdfc', creator: 'ns', assignee: 'dk', reviewer: 'ns', status: 'done', approvedBy: 'ns', approvedAt: now - 9 * d, due: day(-4), created: now - 15 * d,
      desc: 'Policyholders without an account sign in with details they already know.',
      repos: ['renewals-web'],
      solution: { savedAt: now - 10 * d, submittedAt: now - 10 * d, blocks: [S('text', 'Approach', { v: 'Match on policy number and date of birth, then confirm with an OTP to the phone on file. Lock after five failures.' })] },
      activity: [{ at: now - 5 * d, kind: 'done', text: 'Claude Code marked the task done.' }] })
  ];

  const prs = [
    { id: 'payments-api#318', title: 'feat: rate-limit payment status polling', repo: 'payments-api', author: 'rd', reviewer: 'ak', status: 'review', diff: '+214 −40', task: 'PRE-129', at: now - 3 * h, checks: 'passing' },
    { id: 'delivery-api#44', title: 'feat: return the order to the hub after three failed attempts', repo: 'delivery-api', author: 'ak', reviewer: 'ns', status: 'failed', diff: '+96 −12', task: 'PRE-133', at: now - 5 * h, checks: '2 failing' },
    { id: 'rider-api#57', title: 'feat: cursor pagination for nearby orders', repo: 'rider-api', author: 'mr', reviewer: 'ns', status: 'open', diff: '+188 −31', task: 'PRE-136', at: now - 26 * h, checks: 'passing' },
    { id: 'policy-api#12', title: 'fix: retry reminder SMS when the gateway times out', repo: 'policy-api', project: 'hdfc', branch: 'fix/sms-gateway-timeout', author: 'dk', reviewer: 'ns', status: 'open', diff: '+18 −4', task: null, at: now - 35 * m, checks: '1 warning' },
    { id: 'delivery-web#897', title: 'feat: order status timeline', repo: 'delivery-web', author: 'ak', reviewer: 'ns', status: 'merged', diff: '+342 −8', task: 'PRE-125', at: now - 2 * d, checks: 'passing' }
  ];

  const catalogue = {
    when: [
      { type: 'task.created', label: 'A task is created', field: 'Project', def: 'Any project' },
      { type: 'solution.submitted', label: 'A solution is submitted', field: 'Project', def: 'Any project' },
      { type: 'solution.approved', label: 'A solution is approved', field: 'Project', def: 'Any project' },
      { type: 'changes.requested', label: 'Changes are requested', field: 'Project', def: 'Any project' },
      { type: 'pr.merged', label: 'A PR is merged', field: 'Repo', def: 'Any repo', needs: 'github' },
      { type: 'schedule', label: 'On a schedule', field: 'When', def: 'Every weekday 09:00' }
    ],
    if: [
      { type: 'label', label: 'Task has label', field: 'Label', def: 'agent-ready' },
      { type: 'project', label: 'Project is', field: 'Project', def: 'Delivery Tracker' },
      { type: 'over', label: 'Assignee is over capacity' },
      { type: 'pr.links', label: 'PR links a PreCode task' }
    ],
    then: [
      { type: 'slack.post', label: 'Post to Slack', field: 'Channel', def: '#flipkart-delivery', detail: 'via PreCode bot · includes prompt link', needs: 'slack' },
      { type: 'slack.dm', label: 'Send a Slack DM to', field: 'Person', def: 'the reviewer', needs: 'slack' },
      { type: 'github.branch', label: 'Create branch in', field: 'Repo', def: 'delivery-web', needs: 'github' },
      { type: 'github.review', label: 'Request PR review from', field: 'Person', def: 'the task reviewer', needs: 'github' },
      { type: 'linear.issue', label: 'Create Linear issue in', field: 'Team', def: 'PLAT', needs: 'linear' },
      { type: 'jira.issue', label: 'Create Jira issue in', field: 'Project key', def: 'PC', needs: 'jira' },
      { type: 'mcp.call', label: 'Call MCP tool', field: 'Tool', def: 'sentry: list_issues', needs: 'sentry' },
      { type: 'task.create', label: 'Create task in', field: 'Project', def: 'Delivery Tracker' },
      { type: 'task.status', label: 'Set task status to', field: 'Status', def: 'Done' }
    ]
  };

  const step = (kind, type, value) => ({ id: Math.random().toString(36).slice(2, 8), kind, type, value });

  const workflows = [
    { id: 'notify-approval', name: 'Notify on approval', on: true, project: 'flipkart',
      steps: [step('when', 'solution.approved', 'Delivery Tracker'), step('if', 'label', 'agent-ready'), step('then', 'slack.post', '#flipkart-delivery'), step('then', 'github.branch', 'delivery-web')],
      runs: [{ at: now - 9 * h, ok: true, log: ['Trigger: solution.approved PRE-133', 'Condition: label agent-ready matched', 'Slack: posted to #flipkart-delivery', 'GitHub: created branch pre-133-reattempt-failed'] }] },
    { id: 'nightly-triage', name: 'Nightly triage', on: true, project: 'paytm',
      steps: [step('when', 'schedule', 'Every day 02:00'), step('then', 'mcp.call', 'sentry: list_issues'), step('then', 'task.create', 'UPI Checkout SDK')],
      runs: [
        { at: now - 10 * h, ok: false, log: ['Trigger: schedule 02:00', 'MCP: calling sentry: list_issues', 'Error: Sentry MCP timed out after 30s', 'Run failed at step 2'] },
        { at: now - 34 * h, ok: true, log: ['Trigger: schedule 02:00', 'MCP: sentry: list_issues returned 3 issues', 'PreCode: created PRE-150, PRE-149'] }
      ] },
    { id: 'review-on-submit', name: 'Ask for review on submit', on: false, project: 'flipkart',
      steps: [step('when', 'solution.submitted', 'Any project'), step('then', 'slack.dm', 'the reviewer')],
      runs: [] },
    { id: 'close-on-merge', name: 'Close task on merge', on: true, project: 'flipkart',
      steps: [step('when', 'pr.merged', 'Any repo'), step('if', 'pr.links'), step('then', 'task.status', 'Done')],
      runs: [{ at: now - 2 * d, ok: true, log: ['Trigger: pr.merged delivery-web#897', 'Condition: PR links PRE-125', 'PreCode: PRE-125 set to Done'] }] }
  ];

  const integrations = [
    { id: 'precode', kind: 'own', name: 'PreCode MCP server', initials: 'MCP', status: 'connected', endpoint: 'mcp.precode.dev', desc: 'Gives Claude Code and other agents approved solutions as context.' },
    { id: 'slack', kind: 'app', name: 'Slack bot', initials: '#', status: 'reconnect', desc: 'Digests, approval requests and /precode commands.', note: 'Token expired yesterday.' },
    { id: 'github', kind: 'app', name: 'GitHub', initials: 'GH', status: 'connected', desc: 'PRs and checks on the dashboard; branches from workflows.', note: '8 repos' },
    { id: 'gitlab', kind: 'app', name: 'GitLab', initials: 'GL', status: 'off', desc: 'Merge requests and pipelines, for teams on GitLab.' },
    { id: 'azure', kind: 'app', name: 'Azure DevOps', initials: 'AZ', status: 'off', desc: 'Boards work items, repos and pipelines, for teams on Azure.' },
    { id: 'linear', kind: 'app', name: 'Linear', initials: 'LN', status: 'connected', desc: 'Mirror tasks to Linear issues and keep status in sync.', note: 'Team PLAT' },
    { id: 'jira', kind: 'app', name: 'Jira', initials: 'JI', status: 'off', desc: 'Create PreCode tasks from Jira issues, and link back.' },
    { id: 'gdrive', kind: 'app', name: 'Google Drive', initials: 'GD', status: 'off', desc: 'Attach Docs and Slides to solutions as media sections.' },
    { id: 'sentry', kind: 'mcp', name: 'Sentry MCP', initials: 'SE', status: 'connected', endpoint: 'mcp.sentry.dev/mcp', tools: 6, desc: 'Issues and traces for triage workflows.' },
    { id: 'figma', kind: 'mcp', name: 'Figma MCP', initials: 'FI', status: 'off', endpoint: 'mcp.figma.com/mcp', tools: 5, desc: 'Frames as media sections; design context for agents.' },
    { id: 'postgres', kind: 'mcp', name: 'Postgres (read-only)', initials: 'PG', status: 'connected', endpoint: 'stdio · mcp-postgres', tools: 3, desc: 'Schema lookups for data-heavy solutions.' }
  ];

  const clients = [
    { agent: 'Claude Code', user: 'ak', at: now - 4 * m, calls: 38 },
    { agent: 'Claude Code', user: 'mr', at: now - 1 * h, calls: 112 },
    { agent: 'Cursor', user: 'rd', at: now - 22 * h, calls: 9 }
  ];

  const slack = { channels: { flipkart: '#flipkart-delivery', zomato: '#zomato-rider', paytm: '#paytm-upi', hdfc: '#hdfc-renewals' }, digest: true, approvals: true, mentions: false };

  return { v: 3, me: 'ak', users, projects, teams, tasks, prs, catalogue, workflows, integrations, clients, slack, seq: 178, theme: null };
};

/* Project context seeds: a free-form brief plus skill files and documents the assistant and agents can read. */

window.PC_CTX = function () {
  const at = Date.now() - 3 * 864e5;
  const f = (kind, name, body, on = true) => ({ id: 'f' + Math.random().toString(36).slice(2, 8), kind, name, body, on, at });
  return {
    flipkart: {
      context: '# Delivery Tracker for Flipkart\nLive order tracking for customers across the pilot cities.\n\n## Ground rules\n- Customers see words for status, never only colour.\n- Flipkart will not pay for websockets in the pilot: poll every 30 seconds.\n- Do not change the public `Order` response shape. Seller dashboards depend on it.\n',
      files: [
        f('skill', 'delivery-copy.md', '---\nname: delivery-copy\ndescription: Use when writing any customer-facing text about delivery times or status.\n---\n# Delivery copy\n- Say "Between 2 and 4 pm", never "14:00-16:00".\n- Failed attempt: say what happens next first, the reason second.\n- Keep SMS under 160 characters and put the order id first.\n'),
        f('skill', 'pr-conventions.md', '---\nname: pr-conventions\ndescription: Use when opening or reviewing a pull request in any Delivery Tracker repo.\n---\n# Pull request conventions\n- Branch name starts with the task id, for example `PRE-133-reattempt-failed`.\n- Title: `feat:`, `fix:` or `chore:` then a short sentence.\n- One approved solution per PR. Link the task in the description.\n- Add or update tests for every behaviour change.\n'),
        f('doc', 'tracking-architecture.md', '# Tracking architecture\n\n## Shape\nCouriers post their position every 10 seconds to `delivery-api`. The web app polls the order endpoint every 30 seconds and draws the map from the last position.\n\n## Flows\n- Courier taps Arrived -> OTP sent -> courier enters code -> order delivered.\n- Delivery fails -> customer notified -> re-attempt booked or order returned.\n\n## Not in scope\nReal-time websockets for the pilot.\n')
      ]
    },
    zomato: {
      context: '# Rider Onboarding App for Zomato\nA mobile sign-up and onboarding flow for new delivery riders.\n\n## Ground rules\n- Riders are often on 3G and older phones. Every screen must work with a slow or dropped connection.\n- Never mark a document step done until the server confirms the file.\n- Amounts are shown in rupees with Indian digit grouping.\n',
      files: [f('skill', 'low-bandwidth-ui.md', '---\nname: low-bandwidth-ui\ndescription: Use when building any screen in the rider app that loads data or uploads files.\n---\n# Low-bandwidth UI\n1. Load lists in pages of 15.\n2. Save form progress to the device after every valid step.\n3. Upload files in the background with retry and show a Retry now banner after one minute.\n4. Never inline image bytes in an API response; return URLs.\n')]
    },
    paytm: {
      context: '# UPI Checkout SDK for Paytm\nA drop-in UPI payment sheet for merchant apps.\n\n## Ground rules\n- Never create a second charge. If a payment status is unknown, show "Checking payment" and poll.\n- Every write call carries an idempotency key.\n- Merchants must not be able to read data across apps.\n',
      files: [f('skill', 'idempotency-and-retries.md', '---\nname: idempotency-and-retries\ndescription: Use when a payment call can time out and be sent again.\n---\n# Idempotency and retries\n- Key: `merchantId:orderId:attempt-group`. The same key must return the same result.\n- Retry once after 20 seconds. Then poll status; do not retry again.\n- Log both attempts so support can see them.\n')]
    },
    hdfc: {
      context: '# Policy Renewal Portal for HDFC Life\nSelf-serve renewals for policyholders.\n\n## Ground rules\n- Premium amounts come from the policy API only. Never compute them in the browser.\n- Never message a customer who opted out. Check at send time.\n- Accessibility: every flow must work with a screen reader and at 200% zoom.\n',
      files: []
    }
  };
};
