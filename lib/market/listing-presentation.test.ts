import { describe, expect, it } from 'vitest';
import { applicableCover, recommendCover, encodeSellerNotes, readSellerNotes, preservedLegacyDescription, manufacturerModelFacts, verifiedModelFacts, type CoverAssessment } from '@/apps/mobile/lib/listing-presentation';
import { primaryListingImageUrl, reorderListingImagesForPrimary, storyImages } from './listing-images';
const ids = ['sole','heel','tag','side','top','detail'];
const a = (photo:number, view:CoverAssessment['view'], overrides: Partial<CoverAssessment> = {}):CoverAssessment => ({
  photo,view,sharp:true,whole:true,clean_background:true,clipped:false,confidence:.95,...overrides
});
describe('cover presentation',()=>{
  const assessments = [a(1,'sole'),a(2,'heel'),a(3,'tag'),a(4,'side'),a(5,'top'),a(6,'detail')];
  it('chooses photo four, preserves original rows, and shares the same cover',()=>{
    const rec = recommendCover(ids, assessments);
    expect(applicableCover(rec, ids, false)).toBe('side');
    const rows = ids.map((id,display_order)=>({id, display_order, public_url:id+'.jpg',originalUpload:'original-'+id}));
    const next = reorderListingImagesForPrimary(rows,'side');
    expect(next.map(r=>r.id)).toEqual(['side','sole','heel','tag','top','detail']);
    expect(rows.map(r=>r.id)).toEqual(ids);
    expect(next[0].originalUpload).toBe('original-side');
    expect(primaryListingImageUrl(next)).toBe('side.jpg');
    expect(storyImages(next)[0]).toBe('side.jpg');
  });
  it('honors explicit, stale, incomplete, duplicate or uncertain assessments',()=>{
    const rec = recommendCover(ids,assessments);
    expect(applicableCover(rec,ids,true)).toBeNull();
    expect(applicableCover(rec,ids.slice(1),false)).toBeNull();
    expect(recommendCover(ids,assessments.slice(1))).toBeNull();
    expect(recommendCover(ids,[...assessments.slice(0,5),a(5,'side')])).toBeNull();
    expect(recommendCover(ids,assessments.map(x=>({...x,confidence:.5})))).toBeNull();
    expect(recommendCover(ids,assessments.map(x=>({...x,clipped:true})))).toBeNull();
  });
  it('prefers a whole clear side view over top and falls back to top when side is clipped',()=>{
    expect(recommendCover(ids,assessments.map(x=>x.photo===4?{...x,clipped:true}:x))?.imageId).toBe('top');
    expect(recommendCover(ids,assessments.map(x=>x.photo===4||x.photo===5?{...x,clipped:true}:x))?.imageId).toBe('heel');
  });
});
describe('seller notes and model facts',()=>{
  it('preserves exact attested words and whitespace',()=>{
    const note='  Light toe wear.\nOriginal laces.  ';
    expect(readSellerNotes(encodeSellerNotes(note)).seller_notes).toBe(note);
    expect(readSellerNotes(encodeSellerNotes('')).seller_notes).toBe('');
  });
  it('never labels mixed legacy text as seller notes or exposes original through public presentation',()=>{
    const original='Mixed old copy. Technical paragraph.';
    expect(readSellerNotes(original)).toEqual({seller_notes:null,description_provenance:'legacy'});
    expect(readSellerNotes(original,true).legacy_description).toBe(original);
    expect(readSellerNotes(null).description_provenance).toBe('empty');
  });
  it('allows an old client to echo legacy copy, but not erase or alter it',()=>{
    expect(preservedLegacyDescription('  Original.\n', 'Original.')).toBe(true);
    expect(preservedLegacyDescription('Original.', '')).toBe(false);
    expect(preservedLegacyDescription('Original.', null)).toBe(false);
    expect(preservedLegacyDescription('Original.', 'Changed')).toBe(false);
  });
  it('rejects sensitive text rather than automatically editing the seller',()=>{
    expect(()=>encodeSellerNotes('Text me at 919-555-1234')).toThrow();
    expect(()=>encodeSellerNotes('email a@example.com')).toThrow();
    expect(readSellerNotes('[[guild-seller-notes:v1]]\nCall me at 9195551234').seller_notes).toBeNull();
  });
  it('publishes only exact-match manually verified short model facts',()=>{
    const row={brand:'ASICS',model:'Aggressor 4',source:'manual',verified:true,upper_material:'Mesh',sole_description:'Rubber',closure_type:'Laces',history_text:'Marketing paragraph'};
    expect(verifiedModelFacts(row,'ASICS','Aggressor 4')).toEqual(['Upper: Mesh','Sole: Rubber','Closure: Laces']);
    expect(verifiedModelFacts({...row,about_generated_at:'date'},'ASICS','Aggressor 4')).toEqual([]);
    expect(verifiedModelFacts(row,'ASICS','Aggressor 3')).toEqual([]);
    expect(verifiedModelFacts({...row,verified:false},'ASICS','Aggressor 4')).toEqual([]);
    expect(verifiedModelFacts(null,'ASICS','Aggressor 4')).toEqual([]);
  });
});

it('uses exact manufacturer model facts only, never another edition or pair condition',()=>{
  expect(manufacturerModelFacts('ASICS','Aggressor 4')).toEqual(['Lace-up wrestling shoe','Manufacturer heel drop: 3.5 mm']);
  expect(manufacturerModelFacts('ASICS','Aggressor 4 Tokyo')).toEqual([]);
  expect(manufacturerModelFacts('ASICS','Aggressor 3')).toEqual([]);
});
