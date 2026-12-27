// One versioned text for the web, native checkout and immutable acceptance receipt.
export const WAIVER_VERSION = '2026-12-27-family-v1-draft';
export const waiverTitle = 'Training waiver and release of liability';
export const waiverSections = [
  [
    'Who is signing',
    'I am an adult with legal authority to sign. I am either the athlete booking my own training or the parent or legal guardian of each minor listed in this booking. I authorize participation in the selected sessions. A family account or an invitation alone does not give me authority to sign for someone else.',
  ],
  [
    'The coach and The Guild',
    'I choose the independent coach identified at checkout. The coach provides the training and is responsible for the venue, equipment, instruction, supervision and safety procedures. The Guild provides software for scheduling, booking and payment. A listing does not certify the coach’s qualifications, screening or insurance. I can check those details and supervision arrangements directly with the coach before training.',
  ],
  [
    'Risk of injury',
    'Wrestling involves close contact, takedowns, falls, drills and live competition. Risks include skin infections, sprains, broken bones, concussion, neck or spinal injuries, permanent disability and death. I understand and voluntarily accept the inherent risks of the activities I authorize. I will tell the coach directly about relevant injuries or restrictions before practice and ask the athlete to stop if conditions are unsafe.',
  ],
  [
    'Release of my own claims',
    'To the extent the law allows, I release the operator of The Guild and its officers, directors and employees from my own claims for injury, death or property damage arising from participation in the selected training, including claims based on the ordinary negligence of those released. This does not release gross negligence, reckless or intentional misconduct, or any claim the law does not allow me to waive. I do not give up a child’s independent legal rights.',
  ],
  [
    'Emergency care',
    'If urgent care is needed and I cannot respond, I authorize the coach or facility staff to provide basic first aid and seek emergency medical care for the athlete as permitted by law. I will keep my emergency contact information current. Booking through The Guild does not guarantee insurance coverage. I remain responsible for medical costs for which I am legally responsible.',
  ],
  [
    'Session rules and cancellations',
    'The athlete must follow safety instructions. The coach may stop unsafe activity. I will review the price and the cancellation, refund and package terms shown before payment. I will contact the coach about training or changes and The Guild about software issues.',
  ],
  [
    'Photos and recordings',
    'This agreement grants no permission to photograph, record or use an athlete’s image for promotion. Any permission to record or use images must be obtained separately.',
  ],
  [
    'Electronic signature',
    'By checking the agreement box and submitting this booking or request, I sign electronically for the selected athletes and sessions. I can save or print a copy of this waiver.',
  ],
] as const;
export const signingText = {
  guardian:
    'I am an adult parent or legal guardian of each selected minor. I agree to the waiver and release of my own claims and sign electronically.',
  self: 'I am at least 18, legally an adult and booking for myself. I agree to the waiver and release of my own claims and sign electronically.',
};
export type Capacity = keyof typeof signingText;
export function signingCapacity(role: unknown, ageGroup: unknown): Capacity | null {
  if (ageGroup === 'teen') return null;
  if (role === 'parent') return 'guardian';
  if (role === 'youth_wrestler' && ageGroup === 'adult') return 'self';
  return null;
}
export function waiverFields(capacity: Capacity | null, accepted: boolean) {
  return { waiverAccepted: accepted, waiverVersion: WAIVER_VERSION, signingAs: capacity };
}
