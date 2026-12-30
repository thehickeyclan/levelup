-- DISPOSABLE PGlite fixture only. Not a production migration or RPC.
-- All identifiers are synthetic. No real payment/identity data.
CREATE TABLE draft_sale_orders (
  id text PRIMARY KEY,
  recipient_key text,
  verified boolean NOT NULL,
  policy_version text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('sale', 'cash_and_trade')),
  amount_cents bigint NOT NULL CHECK(amount_cents >= 100),
  shipping_cents bigint NOT NULL CHECK(shipping_cents >= 0),
  platform_fee_cents bigint NOT NULL,
  status text NOT NULL CHECK(status IN ('pending', 'paid', 'completed', 'cancelled', 'refunded', 'disputed')),
  fully_paid boolean NOT NULL DEFAULT false,
  delivery_verified boolean NOT NULL DEFAULT false,
  disputed boolean NOT NULL DEFAULT false,
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK(refunded_cents >= 0)
);
CREATE TABLE draft_first_sale_credits (
  -- ONE per canonical provider-verified payout recipient across seller accounts;
  -- not user ID, listing ID, email, device or tenant.
  recipient_key text PRIMARY KEY,
  order_id text NOT NULL UNIQUE REFERENCES draft_sale_orders(id),
  credit_cents bigint NOT NULL CHECK(credit_cents > 0)
);
-- Test-only settlement primitive: one transaction changes the order and grants
-- at most one credit. A return value is NEW credit, never a payout instruction.
-- Production must validate authoritative payment/receipt/identity evidence
-- and preserve immutable order terms before invoking any equivalent.
CREATE FUNCTION draft_complete(p_order text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE o draft_sale_orders%ROWTYPE; saved bigint;
BEGIN
  UPDATE draft_sale_orders SET status='completed'
   WHERE id=p_order AND status='paid' AND fully_paid AND delivery_verified
     AND NOT disputed AND refunded_cents=0 RETURNING * INTO o;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF o.kind <> 'sale' OR o.policy_version <> 'guild-sale-5pct-proposal-v1'
     OR NOT o.verified OR o.recipient_key IS NULL OR btrim(o.recipient_key) = ''
     OR o.platform_fee_cents <> (o.amount_cents * 500 + 5000) / 10000 THEN RETURN 0; END IF;
  INSERT INTO draft_first_sale_credits(recipient_key,order_id,credit_cents)
    VALUES(o.recipient_key,o.id,o.platform_fee_cents)
    ON CONFLICT DO NOTHING RETURNING credit_cents INTO saved;
  RETURN coalesce(saved,0);
END $$;
-- A cancellation or refund before verified completion cannot consume the credit.
-- A post-completion refund leaves the ledger entry intact (no second credit);
-- payout/refund recovery is a separate gate, not a change to payment semantics.
