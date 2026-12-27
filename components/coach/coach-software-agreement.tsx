import { COACH_AGREEMENT_VERSION } from '../../apps/mobile/lib/coach-start';
import { plans } from '@/lib/stripe/coach-software';
import { GUILD_PERCENT_DISPLAY } from '@/lib/pricing';

export function CoachSoftwareAgreement() {
  return (
    <article className="space-y-5 text-sm leading-relaxed">
      <h1 className="font-serif text-2xl font-bold">Coach Software Agreement</h1>
      <p>Draft for legal review · Version {COACH_AGREEMENT_VERSION}</p>
      <section>
        <h2 className="text-lg font-bold">Your coaching business</h2>
        <p>
          You use The Guild to schedule sessions, take bookings and manage your business. You sell coaching
          directly to families. You choose your rates, clients, locations, hours and instruction. The Guild
          does not hire you to coach, assign athletes or guarantee bookings. You can use other tools and keep
          your own client relationships.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold">Getting started</h2>
        <p>
          Create an account, publish a session and share your booking link. Public directory placement is
          separate. A Guild account does not represent an endorsement, credential or background check. Provide
          accurate information and keep your profile and contact details current.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold">Fees and payments</h2>
        <p>
          Check the payment terms shown in your account before posting a paid session. Only the payment
          arrangement you accept applies to that booking.
        </p>
        <p className="mt-2">
          <strong>Existing fee arrangement.</strong> Until you switch to a subscription, the current Guild
          share is {GUILD_PERCENT_DISPLAY}% of session revenue. Check your payout method and close out
          completed sessions. Existing bookings retain the fees agreed at booking.
        </p>
        <p className="mt-2">
          <strong>Upcoming software plans are free until your first booking.</strong> Solo costs ${plans.solo / 100} per month and
          Club costs ${plans.club / 100} per month. The subscription begins with your first paid booking under
          the plan. A request or free session does not start billing. Your plan renews monthly until you pause or cancel. You may pause or cancel at any time. Check
          the effective date before confirming. Guild takes no coaching commission on these bookings.
        </p>
        <p className="mt-2">
          For subscription bookings, the family pays you through your connected Stripe account. You pay
          Stripe’s processing fees. Stripe may require identity and business details. Your payout schedule and
          any optional instant payout fees appear in Stripe. Guild does not advance funds. You are responsible
          for customer support, refunds, disputes and applicable taxes for your coaching business.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold">Safety and families</h2>
        <p>
          Use suitable facilities and equipment, obtain permission to use the space and maintain appropriate
          insurance. Meet applicable credential, screening, reporting and youth safety requirements. Arrange
          supervision, emergency procedures and parent or guardian permission before training a minor.
          Communicate booking details with the responsible adult. Do not assume Guild provides insurance or
          that the family waiver covers your business.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold">Bookings and privacy</h2>
        <p>
          Show families the price, cancellation rules and package terms before payment. Honor existing
          bookings, credits and refund obligations even if you stop using the software. Use family information
          only to provide the agreed services. Get separate permission before using a minor’s photo or video
          in marketing. Protect account access and report safety or privacy concerns promptly.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold">Account terms</h2>
        <p>
          The{' '}
          <a className="underline" href="/terms">
            Terms of Service
          </a>{' '}
          and{' '}
          <a className="underline" href="/privacy">
            Privacy Policy
          </a>{' '}
          also apply. The Guild can restrict access for misuse or safety concerns. Contact support through
          your account for help. Guild Market transactions are separate from coaching.
        </p>
      </section>
    </article>
  );
}
