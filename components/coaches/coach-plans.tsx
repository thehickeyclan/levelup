import Link from 'next/link';

export function CoachPlans() {
  return (
    <section
      id="plans"
      aria-labelledby="plans-heading"
      className="scroll-mt-28 border-y border-white/10 bg-[#12110f]"
    >
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 sm:px-9 md:grid-cols-2 md:gap-12 md:py-14">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-[#e5c183]">
            Coming soon · Not active
          </p>
          <h2 id="plans-heading" className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Monthly coach plans
          </h2>
          <p className="mt-4 max-w-md leading-relaxed text-zinc-300">
            Existing fees and terms still apply to all bookings until the new plans are active. Signing up
            today does not start a subscription.
          </p>
          <Link
            href="/coach-agreement"
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-accent-light underline underline-offset-4"
          >
            Current coach agreement
          </Link>
        </div>
        <div>
          <dl className="grid grid-cols-2 divide-x divide-white/20 border-b border-white/20 pb-5">
            {[['Solo', '$20'], ['Club', '$49']].map(([name, price]) => (
              <div key={name} className="pl-4 first:pl-0 sm:pl-8">
                <dt className="font-semibold text-[#e5c183]">{name}</dt>
                <dd className="mt-1 text-sm text-zinc-300">
                  <strong className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {price}
                  </strong>
                  /month
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 font-semibold">
            Both plans will be free until your first paid booking. Pause anytime.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            Under these plans, parents will pay coaches directly through Stripe. Guild will take zero
            commission on coaching sessions. Standard Stripe processing fees apply. Coaches will need to
            complete Stripe verification for direct payments.
          </p>
        </div>
      </div>
    </section>
  );
}
