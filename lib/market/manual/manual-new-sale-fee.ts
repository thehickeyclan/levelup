/** Staged new manual-v1 cash sales only. Never recalculate a historical deal. */
export function manualNewSaleFee(itemCents:number):number {
 if(!Number.isSafeInteger(itemCents)||itemCents<2500)throw Error('New shoe sales must be at least $25');
 return Math.floor((itemCents*7+50)/100);
}
