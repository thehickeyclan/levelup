import { NextResponse } from 'next/server';

// Old installed clients must not generate unbound, reusable family links.
export function GET() {
  return NextResponse.json({error:'Use Family access to invite a specific parent.'},{status:410});
}
