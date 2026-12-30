// One policy for web, iPhone and the write/review APIs. Never derive an editable name from account data.
export const handleRules =
  '4–20 characters. Start with a letter. Use up to 4 digits and single underscores between words.';
export const handleGuidance =
  'Try a wrestling nickname like mattempo or pivot_room. Skip real names, contact info, teams and brands.';
export const handleReview = 'Only approved names go public. Your current name stays until review.';
export type HandleEditorState = {
  active?: { id: string; handle: string };
  pending?: { id: string; handle: string };
  canRequest: boolean;
  fallback: string;
  declined?: boolean;
};
export type HandleAction =
  | { action: 'request'; handle: string }
  | { action: 'cancel' | 'reset'; id: string };

export const adjectives = [
  'Iron',
  'Swift',
  'Bold',
  'Frost',
  'Royal',
  'Stone',
  'Gold',
  'Quick',
  'Steel',
  'Red',
  'Blue',
  'Silver',
  'Onyx',
  'Copper',
  'Storm',
  'Slate',
];
export const mascots = [
  'Falcon',
  'Hawk',
  'Fox',
  'Tiger',
  'Eagle',
  'Bear',
  'Lion',
  'Lynx',
  'Wolf',
  'Ram',
  'Bison',
  'Panther',
  'Puma',
  'Dragon',
  'Raven',
  'Cobra',
];

// Same lookalike key as the tenant-scoped SQL index. Keep regex syntax untouched.
const fold = (name: string) =>
  name.replace(/_/g, '').replace(/[0134578l]/g, (c) => 'oieastbi'['0134578l'.indexOf(c)]);
const generated = new RegExp(
  '^(' +
    adjectives.map((word) => fold(word.toLowerCase())).join('|') +
    ')(' +
    mascots.map((word) => fold(word.toLowerCase())).join('|') +
    ')([0-9oilszbeat]{1,5})?$',
  'i',
);
const official =
  /guild|admin|moderator|support|official|verif[iy]|staff|security|helpdesk|trustandsafety|customer(service|care)|billing|payments?|payout|checkout|refund|escrow|system|recruitwrestlers|ncunited|usawrestling|teamusa|ncaa|nike|adidas|asics|rudis|paypal|venmo|stripe|cashapp|zelle/;
const officialLookalikes = new RegExp(official.source.replace(/l/g, 'i'));
const prohibited =
  /fuck|fvck|shit|bitch|cunt|nigg|fagg|nazi|hitler|whitesupremacy|whitepower|kkk|1488|porn|sex|nude|naked|onlyfans|dick|cock|pussy|boob|horny|daddy|milf|rape|pedo|asshole|killself|scam|freecash|phuck|fuk|fck|wtf|bastard|slut|whore|nasty|sugarbaby|onlyfan|blowjob|dildo|hentai|xxx|420|6969|freaky/;
const reserved = new Set(
  [
    'root',
    'null',
    'undefined',
    'login',
    'logout',
    'signup',
    'account',
    'settings',
    'seller',
    'store',
    'shop',
    'market',
    'coach',
    'coaches',
    'marketplace',
    'orders',
    'offers',
    'trades',
    'messages',
    'inbox',
    'vault',
    'help',
    'report',
    'contact',
    'everyone',
    'anonymous',
    'deleted',
    'owner',
    'founder',
    'moderation',
    'service',
    'test',
  ].map(fold),
);
export function checkHandle(input: unknown) {
  const raw = typeof input === 'string' ? input.trim().replace(/^@/, '') : '';
  const handle = raw.toLowerCase();
  if (!/^[A-Za-z](?:[A-Za-z0-9]|_(?!_)){2,18}[A-Za-z0-9]$/.test(raw) || /(?:\D*\d){5}/.test(raw))
    return { handle, error: handleRules };
  const compact = handle.replace(/_/g, '');
  const folded = fold(compact);
  for (const name of [compact, folded, folded.replace(/(.)\1+/g, '$1')]) {
    if (
      generated.test(name) ||
      reserved.has(name) ||
      official.test(name) ||
      officialLookalikes.test(name) ||
      prohibited.test(name) ||
      prohibited.test(name.replace(/l/g, 'i'))
    )
      return {
        handle,
        error: 'Choose a different nickname. No impersonation, brands or inappropriate language.',
      };
  }
  return { handle, error: null };
}
export function storefrontPath(id: string, handle?: string | null) {
  return handle ? '/market/s/' + encodeURIComponent(handle) : '/market/seller/' + encodeURIComponent(id);
}
