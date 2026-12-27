'use client';
import {familyReturn} from '@/lib/family-return';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { createClient } from '@/lib/supabase/client';
import { useTenant } from '@/components/theme-provider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { isTocGiveawayOpen } from '@/lib/toc-giveaway';
import { AccountAge } from '@/components/account-age';
import Link from 'next/link';
import { isValidUsZipCode } from '@/lib/us-zip';

const signupSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(80),
  lastName: z.string().min(1, 'Last name is required').max(80),
  zipCode: z
    .string()
    .min(1, 'Home ZIP code is required')
    .refine(isValidUsZipCode, 'Enter a valid U.S. ZIP code (5 digits or ZIP+4)'),
  phone: z
    .string()
    .min(1, 'Cell phone is required')
    .refine((v) => v.replace(/\D/g, '').length >= 10, 'Enter a valid 10-digit cell number'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),

  discountCode: z.string().optional(),
});

type SignupFormValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const refFromUrl = searchParams?.get('ref')?.trim() || undefined;
  const [ageGroup,setAgeGroup]=useState('');
  const [reveal,setReveal]=useState(false);
  const roleParam = searchParams?.get('role')?.toLowerCase();
  const campaign = searchParams?.get('campaign')?.trim() || undefined;
  const redirectTo = searchParams?.get('redirect')?.trim();
  const safeRedirect=familyReturn(redirectTo)?redirectTo:null;
  const marketSignup=safeRedirect?.startsWith('/market/');
  const tenant = useTenant();
  const supabase = createClient(tenant.slug);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** True when signup URL had ?ref= or browser already stored a referral code from a prior visit. */
  const [referralLinkActive, setReferralLinkActive] = useState(false);
  const isYouthWrestlerSignup = roleParam === 'youth_wrestler' || roleParam === 'athlete' || roleParam === 'wrestler';
  const isTocCampaign = campaign?.toLowerCase() === 'toc_2026' && isTocGiveawayOpen();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (refFromUrl) {
        window.localStorage.setItem('guild_referral_code', refFromUrl);
        setReferralLinkActive(true);
      } else if (window.localStorage.getItem('guild_referral_code')?.trim()) {
        setReferralLinkActive(true);
      }
    } catch {
      /* ignore */
    }
  }, [refFromUrl]);

  // Go straight to account creation when a coach selected signup.
  useEffect(() => {
    if (roleParam === 'coach') {
      router.replace('/signup/coach');
    }
  }, [roleParam, router]);

  const form = useForm<SignupFormValues>({
    resolver: zodResolver(isYouthWrestlerSignup ? signupSchema.extend({ zipCode: z.string() }) : signupSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      zipCode: '',
      phone: '',
      email: '',
      password: '',

      discountCode: '',
    },
  });

  const onSubmit = async (values: SignupFormValues) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          zipCode: isYouthWrestlerSignup ? undefined : values.zipCode.trim(),
          phone: values.phone.trim(),
          email: values.email,
          password: values.password,
          ageGroup:isYouthWrestlerSignup?ageGroup:undefined,
          role: isYouthWrestlerSignup ? 'youth_wrestler' : 'parent',
          athletePhone: isYouthWrestlerSignup ? values.phone.trim() : undefined,
          campaign: campaign || undefined,
          discountCode: values.discountCode?.trim() || undefined,
          referralCode:
            (typeof window !== 'undefined'
              ? window.localStorage.getItem('guild_referral_code')?.trim()
              : undefined) ||
            refFromUrl ||
            undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Signup failed');
        setLoading(false);
        return;
      }

      // Auto-login after signup using Supabase client
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (authError || !authData.user) {
        router.push('/login?message=signup_success'+(safeRedirect?'&redirect='+encodeURIComponent(safeRedirect):''));
        return;
      }

      // If they came from a redirect (e.g. join link), send them back after signup
      if (safeRedirect) {
        router.push(safeRedirect);
        router.refresh();
        return;
      }

      // Training is the parent/athlete home: join an available session or request one from a coach.
      router.push(isYouthWrestlerSignup?'/training':'/wrestlers/add?redirect=/training');
      router.refresh();
    } catch (err) {
      setError('An unexpected error occurred');
      setLoading(false);
    }
  };

  // If role=coach, show loading while redirecting
  if (roleParam === 'coach') {
    return (
      <div className="container mx-auto px-4 py-5 flex items-center justify-center min-h-screen">
        <p className="text-muted-foreground">Redirecting to coach signup...</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-5 flex items-center justify-center min-h-screen">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-foreground font-serif">
            {isYouthWrestlerSignup ? 'Wrestler Sign Up' : marketSignup?'Guild Market · Parent account':'Parent Sign Up'}
          </CardTitle>
          <CardDescription>
            {isYouthWrestlerSignup
              ? 'Follow coaches and find training.'
              : marketSignup?'Create a free family account to make offers, buy shoes and track orders.':'Use your own contact information to book training for your child.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isTocCampaign && isYouthWrestlerSignup && (
            <div className="mb-4 rounded-md border border-accent/40 bg-accent/10 px-3 py-3 text-sm text-foreground">
              <p className="font-semibold text-accent">Tournament of Champions entry</p>
              <p className="mt-1 text-muted-foreground">
                Create a free wrestler account by September 15 for a chance to win $100 in Guild
                training credit. No purchase necessary.
              </p>
            </div>
          )}
          {error && (
            <div className="mb-4 p-3 bg-destructive/10 border border-destructive rounded-md">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          {isYouthWrestlerSignup&&<AccountAge value={ageGroup} onChange={setAgeGroup}/>}
          {(!isYouthWrestlerSignup||ageGroup==='teen'||ageGroup==='adult')&&<Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First name</FormLabel>
                      <FormControl>
                        <Input placeholder="First name" autoComplete="given-name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last name</FormLabel>
                      <FormControl>
                        <Input placeholder="Last name" autoComplete="family-name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              {!isYouthWrestlerSignup && (
              <FormField
                control={form.control}
                name="zipCode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Home ZIP code</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. 27514"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {`Used to show coaches and programs near your family (maps and discovery).`}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              )}
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cell phone</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        placeholder="Mobile number"
                        autoComplete="tel"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {isYouthWrestlerSignup
                        ? 'Used for training alerts, coach messages, and account recovery.'
                        : marketSignup?'Use a parent’s number for account and order updates.':'Required for session texts and coach contact (same standard as wrestler signup).'}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="you@example.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <div className="flex items-center gap-2"><Input type={reveal?'text':'password'} autoComplete="new-password" placeholder="At least 6 characters" {...field} /><button className="min-h-11 px-2 text-sm" type="button" onClick={()=>setReveal(!reveal)}>{reveal?'Hide':'Show'}</button></div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {!isYouthWrestlerSignup&&<details><summary className="min-h-11 cursor-pointer py-2 text-sm text-accent">Have a promo code?</summary>
              {referralLinkActive && (
                <p className="text-sm text-muted-foreground rounded-md border border-border bg-muted/40 px-3 py-2">
                  You&apos;re signing up through a referral link — $10 toward your first session will be
                  added to your account automatically. Leave the field below blank unless you also have
                  a separate Guild promo or discount code.
                </p>
              )}

              <FormField
                control={form.control}
                name="discountCode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Promo or discount code (optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. FAMILY10" autoComplete="off" {...field} />
                    </FormControl>
                    <FormDescription>
                      Only for codes issued by The Guild (percent-off promos). Not for friend referrals.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              </details>}
              <p className="text-sm">By creating an account, you agree to the <Link className="underline" target="_blank" href="/terms">Terms</Link> and <Link className="underline" target="_blank" href="/privacy">Privacy Policy</Link>.</p>
              <Button type="submit"  className="w-full bg-accent hover:bg-accent-hover text-black" disabled={loading}>
                {loading
                  ? 'Creating account...'
                  : isTocCampaign && isYouthWrestlerSignup
                    ? 'Create Account + Enter Drawing'
                    : 'Create Account'}
              </Button>
            </form>
          </Form>}

          <div className="mt-6 text-center text-sm space-y-2">
            <p className="text-muted-foreground">
              Already have an account?{' '}
              <Link
                href={safeRedirect ? `/login?redirect=${encodeURIComponent(safeRedirect)}` : '/login'}
                className="text-accent hover:underline"
              >
                Sign in
              </Link>
            </p>
            <p className="text-muted-foreground">
              Want to coach?{' '}
              <Link href="/signup/coach" className="text-accent hover:underline">
                Create a coach account
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
