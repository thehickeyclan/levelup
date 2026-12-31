// A non-binding, private negotiation card. Never use a message as payment or offer authority.
const prefix = 'Counter proposal: ';
const terms = 'Item price only. Buyer-paid tracked shipping and applicable tax are calculated separately before acceptance.';
const tradeTerms = 'Cash adjustment for the same offered pair only. Shipping and applicable tax are confirmed separately. Not binding.';
export function encodeCounterProposal(cents: unknown, note: unknown, cashAdjustment = false): string {
  if (typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents < 100 || cents > 2147483647)
    throw Error('Enter a valid item price.');
  if (typeof note !== 'string' || note.length > 500) throw Error('Note must be 500 characters or less.');
  const clean = note.trim();
  if (/@[^\s]+\.[a-z]{2,}|https?:\/\/|(?:\d[\s().-]*){10,}/i.test(clean))
    throw Error('Keep contact and payment details out of your note.');
  return prefix + '$' + (cents / 100).toFixed(2) + '\n' + (cashAdjustment ? tradeTerms : terms) + (clean ? '\nNote: ' + clean : '');
}
export function readCounterProposal(body: string) {
  const match = /^Counter proposal: (\$\d+\.\d{2})\n([^\n]+)(?:\nNote: ([\s\S]+))?$/.exec(body);
  if (!match || (match[2] !== terms && match[2] !== tradeTerms)) return null;
  return { price: match[1], note: match[3] || '' };
}
export const proposalDeliveryCopy = 'Private price proposal received. Shipping and tax must be confirmed before acceptance.';
