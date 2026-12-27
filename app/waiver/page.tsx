import { WAIVER_VERSION } from '@/lib/waiver';

export const metadata = { title: 'Participation Waiver' };

// Review draft. Keep the displayed version and the server's acceptance record in sync.
export default function WaiverPage() {
  return (
    <div className="container mx-auto max-w-2xl px-4 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          Waiver, Assumption of Risk &amp; Medical Authorization
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Version {WAIVER_VERSION} · Draft pending legal review
        </p>
      </div>

      <div className="space-y-4 text-sm leading-6 text-foreground/90">
        <p>
          By booking this session, I confirm that I am the parent or legal guardian of the
          athlete named in this booking (&ldquo;Athlete&rdquo;), and I agree to the
          following on behalf of myself and the Athlete:
        </p>

        <h2 className="font-semibold text-foreground">1. The activity</h2>
        <p>
          Wrestling instruction involves physical contact, takedowns, drilling, and live
          wrestling with a coach and, in group sessions, other athletes. I am booking training with the independent coach named
          in my booking. That coach chooses the location, exercises and level of contact
          and is responsible for instruction, supervision and safety. The Guild provides
          the software for scheduling, booking and payment. A listing on The Guild does
          not certify a coach’s qualifications, insurance or background check. I can ask
          the coach about those details before booking.
        </p>

        <h2 className="font-semibold text-foreground">2. Inherent risks</h2>
        <p>
          I understand that wrestling carries inherent risks that cannot be eliminated,
          including sprains, fractures, dislocations, skin infections, concussions and
          other head or neck injuries, and in rare cases serious or catastrophic injury. I
          understand that no coach, facility, or platform can guarantee the Athlete&apos;s
          safety.
        </p>

        <h2 className="font-semibold text-foreground">3. Assumption of risk</h2>
        <p>
          I voluntarily accept and assume the inherent risks of the Athlete&apos;s
          participation, and I confirm the Athlete is physically able to participate. I
          will disclose any relevant medical condition, injury, or restriction to the
          coach before the session.
        </p>

        <h2 className="font-semibold text-foreground">4. Release</h2>
        <p>
          To the fullest extent permitted by applicable law, I release the operator of The Guild
          and its officers and employees from claims arising from
          the Athlete&apos;s participation, except claims arising from gross negligence or
          intentional misconduct. I understand that the law may not permit a parent to
          release a minor&apos;s own claims, and nothing in this document asks me to
          surrender a right the law does not allow me to surrender.
        </p>

        <h2 className="font-semibold text-foreground">5. Medical authorization</h2>
        <p>
          If the Athlete is injured and I cannot be reached, I authorize the coach or
          facility staff to administer basic first aid and, in an emergency, to seek
          emergency medical treatment for the Athlete. I am responsible for the cost of
          medical care not covered by insurance.
        </p>

        <h2 className="font-semibold text-foreground">6. Insurance</h2>
        <p>
          I will ask the coach or facility about insurance coverage. Booking through
          The Guild does not guarantee coverage for the Athlete. Any available insurance
          is subject to the policy’s terms, limits and exclusions.
        </p>

        <h2 className="font-semibold text-foreground">7. Conduct</h2>
        <p>
          The Athlete will follow the coach&apos;s instructions and facility rules. The
          coach may end a session for unsafe conduct. The cancellation and refund terms
          shown before payment apply.
        </p>

        <h2 className="font-semibold text-foreground">8. Cancellations and packages</h2>
        <p>
          I will check the session price and the coach’s cancellation, refund and package
          credit terms before paying. I will contact the coach about training or schedule
          changes and The Guild about technical problems with a booking.
        </p>

        <h2 className="font-semibold text-foreground">9. Photos</h2>
        <p>
          Coaches and the platform may photograph or record sessions for coaching review.
          Use of any image of the Athlete in marketing requires my separate consent.
        </p>

        <p>
          By checking the box at checkout, I acknowledge that I have read and agree to
          this document.
        </p>
      </div>

      <p className="text-xs text-muted-foreground border-t border-border pt-4">
        The Guild uses the date and waiver version to identify your acceptance.
      </p>
    </div>
  );
}
