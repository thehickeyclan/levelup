'use client';
import { sellerShippingNotice, privateProposalNotice, legacyOfferShippingNotice } from '@/apps/mobile/lib/separate-shipping';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Clock3,
  Flag,
  Inbox,
  MessageCircle,
  Send,
  ShieldCheck,
  ImageIcon,
} from 'lucide-react';
import { confirmedProposal, reconcileProposals, type ConfirmedProposal } from '@/lib/market/proposal-history';
import { calcVersionedMarketFees, NEW_SALE_FEE_VERSION, NEW_SALE_MINIMUM_CENTS } from '@/lib/market/fees';
import { encodeCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
import { MessageThread } from '@/components/guild/message-thread';
import { MarketSubNav } from '@/components/market/market-sub-nav';
import { Sheet } from '@/components/market/market-stories';
import { pairPath, saleCents } from '@/apps/mobile/lib/vault';
import {
  canAccept,
  dollars,
  inboxSections,
  offerStatus,
  remaining,
  shoeName,
  sizeLabel,
  terms,
  wearLabel,
  type InboxTab,
  type Offer,
  type Pair,
} from '@/lib/market/offer-inbox';

type Action = 'accept' | 'decline' | 'counter' | 'withdraw' | 'revise' | 'message' | 'report';
type Panel = { offer: Offer; action: Action };
const tabs = [
  ['received', 'Received'],
  ['sent', 'Sent'],
  ['history', 'History'],
] as const;
function amount(o: Offer) {
  if (o.type === 'trade') return 'Trade';
  return (o.type === 'cash_and_trade' ? 'Trade + ' : '') + dollars(o.amount ?? 0);
}

function Shoe({ pair, label }: { pair: Pair | null; label?: string }) {
  if (!pair || pair.status === 'unavailable')
    return (
      <div className="go-pair">
        <span>{label}</span>
        <p>Pair unavailable</p>
      </div>
    );
  return (
    <Link className="go-pair" href={pairPath(pair.id)}>
      {label && <span>{label}</span>}
      <div className="go-photo">
        {pair.image ? <img src={pair.image} alt="" loading="lazy" /> : <ImageIcon size={22} />}
      </div>
      <div>
        <strong>{shoeName(pair)}</strong>
        <p>
          {sizeLabel(pair)} · {wearLabel(pair)}
        </p>
        {!label && !!pair.price_cents && pair.status === 'active' && (
          <p>Asking {dollars(pair.price_cents)}</p>
        )}
      </div>
    </Link>
  );
}

function PairView({ o }: { o: Offer }) {
  if (o.type === 'cash') return <Shoe pair={o.pair} />;
  const incoming = o.direction === 'received';
  return (
    <div className="go-swap">
      <Shoe label="You give" pair={incoming ? o.pair : o.trade} />
      <ArrowLeftRight size={22} aria-hidden />
      <Shoe label="You get" pair={incoming ? o.trade : o.pair} />
    </div>
  );
}

function DealLinks({ o }: { o: Offer }) {
  const checkout = o.direction === 'sent' && o.order?.status === 'pending_payment';
  return (
    <>
      {o.order && (
        <Link
          className="go-main"
          href={
            checkout ? pairPath(o.pair.id) + '/checkout?order=' + o.order.id : '/market/orders/' + o.order.id
          }
        >
          {checkout ? 'Complete purchase' : 'View order'} <ArrowUpRight size={16} />
        </Link>
      )}
      {o.deal && (
        <Link className="go-alt" href={'/market/trade/' + o.deal.id}>
          View trade <ArrowUpRight size={16} />
        </Link>
      )}
    </>
  );
}

function proposalTime(value: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(value));
}
function ProposalStatus({o, pending, message}: {o: Offer; pending: boolean; message: () => void}) {
  const latest = o.proposals?.[0];
  if (o.proposalsUnavailable && !latest) return <p className="go-note">Proposal history unavailable. Check private messages.</p>;
  if (!latest) return null;
  const incoming = o.direction === 'received';
  return <section className="go-proposal" aria-label="Private counter proposal">
    <strong>{o.proposalsUnavailable ? 'Counter sent — response status unavailable' : !pending ? 'Counter proposal history' : latest.repliedAt ? (incoming ? 'Buyer replied privately' : 'You replied privately') : incoming ? 'Counter sent — awaiting buyer response' : 'Counter received — reply privately'}</strong>
    <div className="go-row"><b>{latest.price}</b><time dateTime={latest.sentAt}>{proposalTime(latest.sentAt)}</time></div>
    {latest.repliedAt && <p>Buyer replied {proposalTime(latest.repliedAt)}.</p>}
    {o.proposalsUnavailable && <p>Earlier history unavailable. Check private messages.</p>}
    <p>{o.type==='cash_and_trade'?'Cash adjustment for the same offered pair.':'Item price only.'} This is not an acceptance. No separate proposal deadline; original offer terms stay unchanged.</p>
    {Number.isFinite(Date.parse(o.expires)) && <p>Original offer expiry: {proposalTime(o.expires)}.</p>}
    {o.proposals!.length > 1 && <details><summary>Earlier proposals ({o.proposals!.length-1})</summary>
      {o.proposals!.slice(1).map(p => <div className="go-row" key={p.id}><b>{p.price}</b><time dateTime={p.sentAt}>{proposalTime(p.sentAt)}</time>{p.repliedAt && <p>Buyer replied {proposalTime(p.repliedAt)}</p>}</div>)}
    </details>}
    {o.thread && <button className="go-alt" onClick={message}>{incoming ? 'View private conversation' : 'Reply privately'}</button>}
  </section>;
}
function Card({
  o,
  now,
  history,
  open,
}: {
  o: Offer;
  now: number;
  history: boolean;
  open: (panel: Panel) => void;
}) {
  const incoming = o.direction === 'received';
  const status = offerStatus(o, now);
  const pending = status === 'pending';
  const act = (action: Action) => () => open({ offer: o, action });
  const fee = terms(o);
  return (
    <article className={'go-card' + (history ? ' go-past' : '')}>
      <div className="go-row">
        <span>{incoming ? 'From ' + (o.buyer || 'a buyer') : 'You offered'}</span>
        {pending ? (
          <time dateTime={o.expires}>
            <Clock3 size={14} />
            {o.proposals?.length ? 'Original offer: ' : ''}{remaining(o.expires, now)}
          </time>
        ) : (
          <span className="go-state">{status}</span>
        )}
      </div>
      <PairView o={o} />
      <div className="go-row go-summary">
        <h2>{o.proposals?.length ? 'Original offer · ' : ''}{amount(o)}</h2>
        {history ? (
          <time dateTime={o.created}>
            {new Date(o.created).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'America/New_York',
            })}
          </time>
        ) : o.manualJourney ? <span>Tracked shipping · See order status</span> : o.quoteRequired ? (<span>Private proposal · Shipping quote required</span>) : pending && incoming && o.type === 'cash' ? (
          <span>
            Item proceeds <b>{dollars(fee.payoutCents)}</b> · {o.pair.shipping_cents > 0 ? "+" + dollars(o.pair.shipping_cents) + " buyer-paid postage" : "No postage collected (original terms)"}
          </span>
        ) : o.type === 'cash_and_trade' ? (
          <span>{incoming ? 'You receive cash' : 'You add cash'}</span>
        ) : null}
      </div>
      {!o.manualJourney && o.quoteRequired && pending && <p>{privateProposalNotice(incoming?'seller':'buyer')}</p>}
      {o.quoteRequired && incoming && o.type==='cash' && <p>Platform fee ({Math.round(fee.rate*100)}%{o.feeVersion===NEW_SALE_FEE_VERSION?', processing included':''}) −{dollars(fee.feeCents)} · Item proceeds {dollars(fee.payoutCents)}</p>}
      {o.message && <p className="go-note">{o.message}</p>}
      <ProposalStatus o={o} pending={pending} message={act('message')} />
      {o.manualJourney&&<Link className="go-main" href={`/market/manual-postage/${o.id}`}>Shipping and payment</Link>}
      {!o.manualJourney && pending && incoming && (
        <>
          {!o.quoteRequired && !canAccept(o, now) && <p>This pair is unavailable. Refresh before accepting.</p>}
          <div className="go-actions">
            {!o.quoteRequired && <button className="go-main" onClick={act('accept')} disabled={!canAccept(o, now)}>
              {o.proposals?.length ? 'Accept original offer' : 'Accept'}
            </button>}
            {o.thread && (
              <button className="go-alt" onClick={act((o.type==='cash'||(o.type==='cash_and_trade'&&o.quoteRequired))?'counter':'message')}>
                {(o.type==='cash'||(o.type==='cash_and_trade'&&o.quoteRequired))?(o.proposals?.length?'New proposal':'Counter'):'Discuss trade'}
              </button>
            )}
            <button className="go-alt" onClick={act('decline')}>
              Decline
            </button>
          </div>
        </>
      )}
      {!o.manualJourney && pending && !incoming && (
        <div className="go-actions">
          {o.pair.status === 'active' && (
            <button className="go-alt" onClick={act('revise')}>
              Revise offer
            </button>
          )}
          <button className="go-alt" onClick={act('withdraw')}>
            Withdraw
          </button>
        </div>
      )}
      {status === 'accepted' && <DealLinks o={o} />}
      {o.thread && (
        <div className="go-row go-foot">
          <button onClick={act('message')}>
            <MessageCircle size={17} />
            {history ? 'View messages' : incoming ? 'Message buyer' : 'Message seller'}
          </button>
          <button onClick={act('report')}>
            <Flag size={15} />
            Report
          </button>
        </div>
      )}
    </article>
  );
}

function Confirmation({ offer: o }: { offer: Offer }) {
  const { cash, feeCents, payoutCents, tradeFee, net } = terms(o);
  return (
    <>
      <PairView o={o} />
      <div className="go-breakdown">
        {cash > 0 && (
          <>
            <div className="go-row">
              Cash offer <strong>{dollars(cash)}</strong>
            </div>
            <p>{legacyOfferShippingNotice}</p>
            <div className="go-row">
              Platform fee <span>−{dollars(feeCents)}</span>
            </div>
            <div className="go-row">
              Postage from buyer <span>+{dollars(o.pair.shipping_cents)}</span>
            </div>
            <div className="go-row">
              Payout before label cost <strong>{dollars(payoutCents + o.pair.shipping_cents)}</strong>
            </div>
          </>
        )}
        {!!tradeFee && (
          <div className="go-row">
            Your separate trade fee <strong>{dollars(tradeFee)}</strong>
          </div>
        )}
        {cash > 0 && !!tradeFee && (
          <div className="go-row">
            After fees, excluding postage{' '}
            <strong>
              {net < 0 ? '−' : ''}
              {dollars(Math.abs(net))}
            </strong>
          </div>
        )}
      </div>
      <p>Accepting notifies the buyer and closes all other pending offers on this pair.</p>
      {cash > 0 && (
        <p>
          Item proceeds {dollars(payoutCents)}. {o.pair.shipping_cents > 0 ? "Buyer pays postage separately; you buy the label. Actual net is payout minus label cost." : "Original offer has no separate postage. You pay the label from item proceeds."}
          {" "}
          For a cash sale, the buyer has 24 hours to pay. Wait for confirmation in Orders before shipping.
        </p>
      )}
      {!!tradeFee && <p>Both sides must pay the trade fee. Follow the steps in Guild before shipping.</p>}
    </>
  );
}

const titles: Record<Action, string> = {
  accept: 'Accept this offer?',
  decline: 'Decline this offer?',
  withdraw: 'Withdraw your offer?',
  revise: 'Replace your offer?',
  report: 'Report this offer',
  message: 'Private messages',
  counter: 'Counteroffer',
};
const confirmText = {
  accept: 'Confirm acceptance',
  decline: 'Decline offer',
  withdraw: 'Withdraw offer',
  revise: 'Withdraw and start over',
  report: 'Send report',
};
function OfferPanel({
  panel,
  now,
  close,
  done,
  confirm,
  userId,
}: {
  panel: Panel;
  now: number;
  close: () => void;
  done: (message: string, redirect?: string) => void;
  confirm: (proposal: ConfirmedProposal) => void;
  userId: string;
}) {
  const { offer: o, action } = panel;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const lock = useRef(false);
  const expired = offerStatus(o, now) !== 'pending';
  const enteredCents = saleCents(price);
  const cents = o.type==='cash'&&o.feeVersion===NEW_SALE_FEE_VERSION&&(enteredCents??0)<NEW_SALE_MINIMUM_CENTS?null:enteredCents;
  const [note,setNote] = useState('');
  const [retryOnly,setRetryOnly] = useState(false);
  const requestId = useRef<string | null>(null);
  const priceFees = cents ? calcVersionedMarketFees(cents,o.type==='cash'&&o.feeVersion===NEW_SALE_FEE_VERSION?NEW_SALE_FEE_VERSION:'legacy-tier') : null;
  async function sendCounter() {
    if (lock.current || !cents || !o.thread || (o.type !== 'cash' && !(o.type==='cash_and_trade'&&o.quoteRequired)) || expired) return;
    try { encodeCounterProposal(cents,note); } catch(e) { setError((e as Error).message); return; }
    lock.current=true; setBusy(true); setError(''); setRetryOnly(true);
    requestId.current ??= crypto.randomUUID();
    try {
      const res=await fetch('/api/guild/messages/threads/'+o.thread+'/messages',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({deliveryChannel:'in_app',counterProposal:{offerId:o.id,requestId:requestId.current,amountCents:cents,note}})
      });
      const data=await res.json().catch(()=>null);
      if (!res.ok || data?.message?.id !== requestId.current) {
        // A confirmed rejection before insert can be corrected. Uncertain results retain the same request ID.
        if (res.status===400 && ['This offer is no longer available.','Messaging is unavailable for this conversation','Enter a valid item price.','Keep contact and payment details out of your note.'].includes(data?.error)) setRetryOnly(false);
        throw Error(data?.error || 'Could not confirm. Retry the same proposal.');
      }
      const persisted = confirmedProposal(data.message,o,userId,requestId.current!);
      if (!persisted) throw Error('Could not verify saved proposal. Retry without editing.');
      confirm(persisted);
      done('Counter proposal sent privately. Shipping must be confirmed before the buyer can accept.');
    } catch(e) {setError(e instanceof Error?e.message:'Could not confirm. Retry the same proposal.');}
    finally {lock.current=false;setBusy(false);}
  }
  const stop = () => {
    if (!lock.current) close();
  };
  async function submit() {
    if (lock.current || action === 'message' || action === 'counter') return;
    const report = action === 'report';
    if (
      !report &&
      (offerStatus(o, Date.now()) !== 'pending' || (action === 'accept' && !canAccept(o, Date.now())))
    )
      return setError('This offer is no longer available.');
    const withdraw = action === 'withdraw' || action === 'revise';
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const url = report
        ? '/api/guild/messages/reports'
        : '/api/market/offers/' + o.id + (withdraw ? '' : '/respond');
      const res = await fetch(url, {
        method: withdraw ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          report ? { threadId: o.thread, reason, details } : { action: withdraw ? 'withdraw' : action }
        ),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !(data?.success || data?.ok))
        throw new Error(
          res.status === 409 || res.status === 400
            ? 'This offer may have changed. Refresh to check it.'
            : 'Could not confirm this action. Refresh before trying again.'
        );
      if (report) return done('Report sent privately to Guild staff.');
      if (action === 'revise')
        return done(
          'Offer withdrawn.',
          pairPath(o.pair.id) + '/offer' + (o.type === 'trade' ? '?trade=1' : '')
        );
      done(
        withdraw ? 'Offer withdrawn.' : action === 'accept' ? 'Offer accepted.' : 'Offer declined.',
        data.redirectUrl
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please refresh and try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Sheet label={titles[action]} close={stop}>
      <div className={"gv-panel go-panel" + (action==="counter"?" go-counter-panel":"")}>
        {action !== "counter" && <p className="gm-kicker">{shoeName(o.pair)}</p>}
        <h2>{titles[action]}</h2>
        {action !== 'report' && expired && action !== 'message' ? (
          <p>This offer is no longer pending. Check History for details.</p>
        ) : action === 'message' ? (
          <>
            <p>Keep payments and messages in Guild. Don’t share your number or address.</p>
            {o.thread && (
              <MessageThread threadId={o.thread} currentUserId={userId} maxHeight="36dvh"
                counterProposals={o.type==='cash'||(o.type==='cash_and_trade'&&!!o.quoteRequired)} placeholder="Write a private message…" />
            )}
          </>
        ) : action === 'counter' ? (
          <>
            <PairView o={o} />
            <p>Current offer · {amount(o)}</p>
            <label>{o.type==='cash_and_trade'?'Cash adjustment ($)':'Item price ($)'}
              <input className="gv-price" inputMode="decimal" placeholder="0.00" value={price}
                disabled={busy||retryOnly} onChange={(e)=>setPrice(e.target.value)} />
              {o.type==='cash'&&o.feeVersion===NEW_SALE_FEE_VERSION&&<small>Minimum $25</small>}
            </label>
            <label>Personal note (optional)
              <textarea rows={2} maxLength={500} placeholder="Add a short note…" value={note}
                disabled={busy||retryOnly} onChange={(e)=>setNote(e.target.value)} />
            </label>
            {priceFees && o.type==='cash' && <div className="go-breakdown">
              <div className="go-row">Platform fee ({Math.round(priceFees.rate*100)}%{o.feeVersion===NEW_SALE_FEE_VERSION?', processing included':''}) <span>−{dollars(priceFees.feeCents)}</span></div>
              <div className="go-row">Estimated item proceeds <strong>{dollars(priceFees.payoutCents)}</strong></div>
              <p>{sellerShippingNotice}</p>
            </div>}
            <p>Private price proposal — not binding. The original offer stays unchanged.</p>
            {error && <p role="alert">{error}</p>}
            <button className="go-main" disabled={busy||!cents} onClick={sendCounter}>
              {busy?'Sending…':retryOnly?'Retry counter':'Send counter'}
            </button>
          </>
        ) : (
          <>
            {action === 'accept' ? (
              <Confirmation offer={o} />
            ) : action === 'report' ? (
              <>
                <p>Send your concern privately to Guild staff.</p>
                <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Choose a reason</option>
                  <option value="unsafe_contact">Asked to go outside Guild</option>
                  <option value="marketplace_dispute">Suspicious deal</option>
                  <option value="harassment">Harassment</option>
                  <option value="spam">Spam</option>
                  <option value="other">Something else</option>
                </select>
                <textarea
                  aria-label="Report details"
                  placeholder="What happened? (optional)"
                  maxLength={1000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </>
            ) : (
              <>
                <PairView o={o} />
                <h3>{amount(o)}</h3>
                <p>
                  {action === 'revise'
                    ? 'This withdraws your offer and notifies the seller. You’ll review and send a new offer separately. The original can’t be restored.'
                    : action === 'withdraw'
                      ? 'The seller will be notified and can no longer accept this offer.'
                      : 'The buyer will be notified. This cannot be undone.'}
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button
              className="go-main"
              onClick={submit}
              disabled={
                busy || (action === 'report' && !reason) || (action === 'accept' && !canAccept(o, now))
              }
            >
              {busy ? 'Working…' : confirmText[action]}
            </button>
          </>
        )}
        <button className="go-alt" onClick={stop} disabled={busy}>
          {action === 'message' || expired ? 'Close' : 'Cancel'}
        </button>
      </div>
    </Sheet>
  );
}

export function OffersInboxClient({
  offers,
  failed,
  initialTime,
  currentUserId,
  filtered,
  initialTab,
}: {
  offers: Offer[];
  failed: boolean;
  initialTime: number;
  currentUserId: string;
  filtered: boolean;
  initialTab?: InboxTab;
}) {
  const router = useRouter();
  const [now, setNow] = useState(initialTime);
  const [confirmed,setConfirmed] = useState<ConfirmedProposal[]>([]);
  useEffect(() => {
    setConfirmed(old => {
      const remaining = old.filter(p=>p.ownerId===currentUserId);
      return remaining.length===old.length?old:remaining;
    });
  },[currentUserId]);
  const visibleOffers = reconcileProposals(offers,confirmed,currentUserId);
  const sections = inboxSections(visibleOffers, now);
  const [tab, setTab] = useState<InboxTab>(
    initialTab ?? (!filtered && !sections.received.length && sections.sent.length ? 'sent' : 'received')
  );
  const [panel, setPanel] = useState<Panel>();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 10000);
    const refresh = () => {
      if (!document.hidden) {
        tick();
        router.refresh();
      }
    };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router]);
  function done(message: string, redirect?: string) {
    setPanel(undefined);
    setNotice(message);
    window.dispatchEvent(new Event('guild-market-counts-changed'));
    if (redirect) router.push(redirect);
    else router.refresh();
  }
  const list = sections[tab];
  const current = panel && visibleOffers.find((o) => o.id === panel.offer.id);
  const change = (next: InboxTab) => {
    setTab(next);
    setNotice('');
  };
  return (
    <main className="gm-store go">
      <div className="go-wrap">
        <p className="gm-kicker">Guild Market</p>
        <div className="go-row go-head">
          <h1>Offers</h1>
          <Link href="/market/my-listings">
            My Vault <ArrowUpRight size={17} />
          </Link>
        </div>
        <MarketSubNav pendingOffers={sections.received.filter((o) => o.status === 'pending').length} />
        {failed ? (
          <section className="go-empty" role="alert">
            <h2>Offers couldn’t load</h2>
            <button className="go-main" onClick={() => router.refresh()}>
              Try again
            </button>
          </section>
        ) : (
          <>
            <div className="go-tabs" aria-label="Offer filters">
              {tabs.map(([key, label]) => (
                <button key={key} aria-pressed={tab === key} onClick={() => change(key)}>
                  {label}
                  {key !== 'history' && !!sections[key].length && <b>{sections[key].length}</b>}
                </button>
              ))}
            </div>
            {filtered && (
              <div className="go-row go-filter">
                <span>Received offers for one pair</span>
                <Link href="/market/offers">Show all pairs</Link>
              </div>
            )}
            {notice && (
              <p role="status" className="go-notice">
                <Check size={16} /> {notice}
              </p>
            )}
            {list.length ? (
              <div className="go-grid">
                {list.map((o) => (
                  <Card key={o.id} o={o} now={now} history={tab === 'history'} open={setPanel} />
                ))}
              </div>
            ) : (
              <section className="go-empty">
                {tab === 'sent' ? (
                  <Send size={28} />
                ) : tab === 'history' ? (
                  <Clock3 size={28} />
                ) : (
                  <Inbox size={30} />
                )}
                <h2>
                  {tab === 'received'
                    ? 'No offers waiting'
                    : tab === 'sent'
                      ? 'No active offers sent'
                      : 'No past offers yet'}
                </h2>
                <p>
                  {tab === 'received'
                    ? 'Open a pair to offers in My Vault.'
                    : tab === 'sent'
                      ? 'Find a pair you like and tap Make an offer.'
                      : 'Closed offers will appear here.'}
                </p>
                {tab === 'received' ? (
                  <Link className="go-main" href="/market/my-listings">
                    Open My Vault
                  </Link>
                ) : (
                  <Link className="go-main" href="/market">
                    Browse shoes
                  </Link>
                )}
                {tab !== 'history' && !!sections.history.length && (
                  <button className="go-alt" onClick={() => change('history')}>
                    View past offers ({sections.history.length})
                  </button>
                )}
              </section>
            )}
            <p className="go-safety">
              <ShieldCheck size={18} />
              Keep payments and messages in Guild. Ask a parent before making a deal.
            </p>
          </>
        )}
      </div>
      {panel && current && (
        <OfferPanel
          key={current.id + panel.action}
          panel={{ ...panel, offer: current }}
          close={() => setPanel(undefined)}
          done={done}
          confirm={p=>setConfirmed(old=>[...old.filter(x=>x.id!==p.id),p])}
          userId={currentUserId}
          now={now}
        />
      )}
    </main>
  );
}
