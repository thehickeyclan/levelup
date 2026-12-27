export const COACH_AGREEMENT_VERSION = '2026-12-27-software-draft';

export const coachSignupOffer = 'Free until your first booking.';
export const coachBookingFee = 'Guild currently takes 15% of each paid booking.';

// A short, optional walkthrough shared by both clients.
export const firstSessionSteps = [
  {
    title: 'Choose a session',
    text: 'Pick Private for one athlete, Partner for two, or Small group for more.',
  },
  {
    title: 'Set the details',
    text: 'Choose a location, date and time. Check the length and enter your price per athlete.',
  },
  {
    title: 'Choose who can book',
    text: 'Private lessons are invite only. For partner or group sessions, choose Public or Invite only.',
  },
  {
    title: 'Create and share',
    text: 'Tap Create session. Check the details, then send the booking link to the parent.',
  },
] as const;
export const coachResources = [
  ['Coach agreement', '/coach-agreement'],
  ['Terms', '/terms'],
  ['Family waiver', '/waiver'],
  ['Privacy', '/privacy'],
] as const;
