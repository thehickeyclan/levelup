import { createHash } from 'node:crypto';
// Use an existing primary key as a concurrency gate, without a schema change.
export function proposalKey(kind: 'offer'|'thread', ...parts: string[]) {
 const hex=createHash('sha256').update(JSON.stringify([kind,...parts])).digest('hex');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-8'+hex.slice(17,20)+'-'+hex.slice(20,32);
}
