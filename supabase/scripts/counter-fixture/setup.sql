-- DISPOSABLE POSTGRES ONLY. Never a production migration.
\set ON_ERROR_STOP on
DO $$
BEGIN
 IF current_database() !~ '^guild_counter_test_' OR to_regclass('public.market_offers') IS NOT NULL
 THEN RAISE EXCEPTION 'Use a fresh, explicitly authorized Guild counter test database'; END IF;
END $$;
CREATE SCHEMA guild_counter_fixture;
SET search_path = guild_counter_fixture, pg_catalog;
CREATE TABLE listings (
 id text PRIMARY KEY, tenant text NOT NULL, seller text NOT NULL,
 active boolean NOT NULL DEFAULT true, locked_by text, quantity integer NOT NULL CHECK(quantity>=0)
);
CREATE TABLE offers (
 id text PRIMARY KEY, listing text NOT NULL REFERENCES listings(id),
 tenant text NOT NULL, buyer text NOT NULL, proposer text NOT NULL,
 revision integer NOT NULL, amount integer NOT NULL, status text NOT NULL,
 expires_at timestamptz NOT NULL, accepted_order bigint
);
CREATE TABLE quotes (
 id text PRIMARY KEY, tenant text NOT NULL, offer text NOT NULL REFERENCES offers(id),
 buyer text NOT NULL, revision integer NOT NULL, amount integer NOT NULL,
 postage integer NOT NULL CHECK(postage>0), tax integer NOT NULL CHECK(tax>=0),
 expires_at timestamptz NOT NULL, verified boolean NOT NULL, consumed boolean NOT NULL DEFAULT false
);
CREATE TABLE orders (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, listing text NOT NULL REFERENCES listings(id),
 offer text UNIQUE REFERENCES offers(id), quote text UNIQUE REFERENCES quotes(id),
 buyer text NOT NULL, amount integer NOT NULL, postage integer NOT NULL, tax integer NOT NULL,
 accepted_actor text, accepted_revision integer, status text NOT NULL DEFAULT 'pending_payment'
);
CREATE TABLE outbox (
 order_id bigint PRIMARY KEY REFERENCES orders(id), recipient text NOT NULL, state text NOT NULL DEFAULT 'pending'
);
CREATE TABLE blocks (actor text NOT NULL, other_actor text NOT NULL, PRIMARY KEY(actor,other_actor));
-- Reference transaction for the actual PostgreSQL lock/idempotency test; no connection to app/API.
-- Production adapter additionally needs real persisted quotes, eligibility, seller payouts, and signed checkout.
CREATE FUNCTION accept_counter(p_tenant text,p_offer text,p_actor text,p_revision integer,p_quote text,p_force_rollback boolean DEFAULT false)
RETURNS bigint LANGUAGE plpgsql SET search_path=guild_counter_fixture,pg_catalog AS $$
DECLARE l listings%ROWTYPE; o offers%ROWTYPE; q quotes%ROWTYPE; prior orders%ROWTYPE; oid bigint;
BEGIN
 -- Lock the same parent as Buy Now, before locking the offer or quote.
 SELECT x.* INTO l FROM listings x JOIN offers y ON y.listing=x.id
  WHERE y.id=p_offer AND x.tenant=p_tenant AND y.tenant=p_tenant FOR UPDATE OF x;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable'; END IF;
 SELECT * INTO o FROM offers WHERE id=p_offer AND tenant=p_tenant FOR UPDATE;
 IF NOT FOUND OR p_actor NOT IN (l.seller,o.buyer) OR p_actor=o.proposer
 THEN RAISE EXCEPTION 'Unavailable'; END IF;
 IF EXISTS(SELECT 1 FROM blocks WHERE (actor=l.seller AND other_actor=o.buyer) OR (actor=o.buyer AND other_actor=l.seller))
 THEN RAISE EXCEPTION 'Blocked'; END IF;
 -- Exact duplicate acceptance can recover the same order, not allocate another one.
 IF o.status='accepted' THEN
  SELECT * INTO prior FROM orders WHERE id=o.accepted_order AND offer=o.id AND buyer=o.buyer
    AND quote=p_quote AND accepted_actor=p_actor AND accepted_revision=p_revision;
  IF FOUND THEN RETURN prior.id; END IF;
  RAISE EXCEPTION 'Offer changed';
 END IF;
 IF o.status<>'open' OR o.revision<>p_revision OR o.expires_at<=clock_timestamp()
  OR NOT l.active OR l.locked_by IS NOT NULL OR l.quantity<1
 THEN RAISE EXCEPTION 'Unavailable'; END IF;
 SELECT * INTO q FROM quotes WHERE id=p_quote AND tenant=p_tenant AND offer=o.id AND buyer=o.buyer
  AND revision=o.revision AND amount=o.amount FOR UPDATE;
 IF NOT FOUND OR NOT q.verified OR q.consumed OR q.expires_at<=clock_timestamp()
 THEN RAISE EXCEPTION 'Verified quote unavailable'; END IF;
 UPDATE listings SET locked_by=o.buyer, quantity=quantity-1 WHERE id=l.id;
 INSERT INTO orders(listing,offer,quote,buyer,amount,postage,tax,accepted_actor,accepted_revision)
 VALUES(l.id,o.id,q.id,o.buyer,o.amount,q.postage,q.tax,p_actor,p_revision) RETURNING id INTO oid;
 UPDATE quotes SET consumed=true WHERE id=q.id;
 UPDATE offers SET status='accepted',revision=revision+1,accepted_order=oid WHERE id=o.id;
 INSERT INTO outbox(order_id,recipient) VALUES(oid,o.proposer);
 IF p_force_rollback THEN RAISE EXCEPTION 'Injected transaction failure'; END IF;
 RETURN oid;
END $$;
CREATE FUNCTION buy_now(p_listing text,p_buyer text) RETURNS bigint LANGUAGE plpgsql
SET search_path=guild_counter_fixture,pg_catalog AS $$
DECLARE l listings%ROWTYPE; oid bigint;
BEGIN
 SELECT * INTO l FROM listings WHERE id=p_listing AND tenant='fixture' FOR UPDATE;
 IF NOT FOUND OR NOT l.active OR l.locked_by IS NOT NULL OR l.quantity<1 OR l.seller=p_buyer
 THEN RAISE EXCEPTION 'Unavailable'; END IF;
 UPDATE listings SET locked_by=p_buyer,quantity=quantity-1 WHERE id=l.id;
 INSERT INTO orders(listing,buyer,amount,postage,tax) VALUES(l.id,p_buyer,10000,845,0) RETURNING id INTO oid;
 RETURN oid;
END $$;
INSERT INTO listings(id,tenant,seller,quantity) VALUES
 ('retry','fixture','seller',1),('race','fixture','seller',1),('rollback','fixture','seller',1),
 ('invalid','fixture','seller',1),('expired','fixture','seller',1);
INSERT INTO offers(id,listing,tenant,buyer,proposer,revision,amount,status,expires_at)
 SELECT id,id,'fixture','buyer','seller',1,10000,'open',
  CASE WHEN id='expired' THEN now()-interval '1 minute' ELSE now()+interval '1 hour' END FROM listings;
INSERT INTO quotes(id,tenant,offer,buyer,revision,amount,postage,tax,expires_at,verified)
 SELECT id,'fixture',id,buyer,revision,amount,845,0,now()+interval '1 hour',id<>'invalid' FROM offers;
