import { coachPayoutFromParentPrice, GUILD_PERCENT_DISPLAY } from '@/lib/pricing';

// Keep the active booking terms separate from the proposed subscription terms.
export function CoachPaymentNote() {
  return (
    <details className="rounded-xl border border-white/15 px-4 text-sm">
      <summary className="cursor-pointer py-4 font-semibold">How payment works</summary>
      <p className="pb-3 leading-relaxed text-white/80">
        You set the session price. Under the current fee schedule, a $60 session pays you $
        {coachPayoutFromParentPrice(60).toFixed(2)}. Guild’s share is {GUILD_PERCENT_DISPLAY}%.
      </p>
      <p className="pb-4 leading-relaxed text-white/80">
        Families pay at checkout. Check your payout details in your profile and close out the session in
        Schedule after practice.
      </p>
    </details>
  );
}
