// The official Instagram post contains the entry instructions and rules.
// Do not accept destinations, prize text or dates from visitor parameters.
export type ShoeGiveaway = {
  prize: string;
  photo: string;
  post: string;
  startsAt: string;
  endsAt: string;
};

export function openGiveaway(campaign: ShoeGiveaway | null, now = Date.now()) {
  if (!campaign || !campaign.prize.trim() ||
    !/^\/giveaways\/[\w-]+\.(webp|jpe?g|png)$/.test(campaign.photo) ||
    !/^https:\/\/www\.instagram\.com\/(p|reel)\/[\w-]+\/$/.test(campaign.post)) return null;
  const { startsAt, endsAt } = campaign;
  // UTC instants only. Invalid dates, partial setup and reversed windows stay closed.
  const instant = (date: string) => {
    const ms = Date.parse(date);
    return Number.isFinite(ms) && new Date(ms).toISOString() === date.replace(/Z$/, '.000Z') ? ms : NaN;
  };
  return now >= instant(startsAt) && now < instant(endsAt) ? campaign : null;
}

export function activeGiveaway() {
  if (process.env.GUILD_SHOE_GIVEAWAY_ENABLED !== 'true') return null;
  return openGiveaway({
    prize: process.env.GUILD_SHOE_PRIZE ?? '',
    photo: process.env.GUILD_SHOE_PHOTO ?? '',
    post: process.env.GUILD_SHOE_POST ?? '',
    startsAt: process.env.GUILD_SHOE_START ?? '',
    endsAt: process.env.GUILD_SHOE_END ?? '',
  });
}
