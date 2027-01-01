import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {view,type Reservation,type Actor} from './manual-postage';
export type Address={line1:string;line2:string;city:string;state:string;zip:string;country:'US'};
type Scope={tenant:string;offerId:string;buyerId:string;ref:string};
const states=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
export function parseAddress(input:unknown):Address{
 if(!input||typeof input!=='object')throw Error('Invalid address');
 const x=input as Record<string,unknown>;
 const field=(key:string,max:number,required=true)=>{
  const v=x[key];if(v==null&&!required)return '';
  if(typeof v!=='string'||v.length>max||/[\x00-\x1f\x7f]/.test(v)||required&&!v.trim())throw Error('Invalid address');
  return v.trim();
 };
 const state=field('state',2).toUpperCase(),zip=field('zip',10).slice(0,5);
 if(!states.has(state)||!/^\d{5}(?:-\d{4})?$/.test(field('zip',10))||x.country!=='US')throw Error('US destination required');
 return {line1:field('line1',120),line2:field('line2',120,false),city:field('city',80),state,zip,country:'US'};
}
function key(encoded:string|undefined){
 if(!encoded||! /^[A-Za-z0-9+/]{43}=$/.test(encoded))throw Error('Private address storage not configured');
 const bytes=Buffer.from(encoded,'base64');if(bytes.length!==32)throw Error('Private address storage not configured');return bytes;
}
const aad=(s:Scope)=>Buffer.from(JSON.stringify([s.tenant,s.offerId,s.buyerId,s.ref]));
export function sealAddress(address:Address,scope:Omit<Scope,'ref'>,secret:string|undefined){
 const ref=randomUUID(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(secret),iv);
 cipher.setAAD(aad({...scope,ref}));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(address),'utf8'),cipher.final()]);
 return {ref,ciphertext:[iv,cipher.getAuthTag(),encrypted].map(b=>b.toString('base64url')).join('.')};
}
export function openAddress(r:Reservation,actor:Actor,ciphertext:string,secret:string|undefined,now:number){
 const ref=view(r,actor,now).addressRef;if(!ref||['expired','completed','payout_recorded','refunded','disputed'].includes(r.stage))throw Error('Unavailable');
 const parts=ciphertext.split('.');if(parts.length!==3)throw Error('Unavailable');
 const [iv,tag,encrypted]=parts.map(p=>Buffer.from(p,'base64url'));
 const decipher=createDecipheriv('aes-256-gcm',key(secret),iv);
 decipher.setAAD(aad({tenant:r.tenant,offerId:r.offerId,buyerId:r.buyerId,ref}));decipher.setAuthTag(tag);
 return parseAddress(JSON.parse(Buffer.concat([decipher.update(encrypted),decipher.final()]).toString('utf8')));
}
