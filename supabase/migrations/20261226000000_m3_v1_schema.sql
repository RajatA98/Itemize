-- Itemize v1 M3: data model, zero-auth lockdown, SECURITY DEFINER RPCs, live ping.
-- Idempotent where practical. Safe to apply on vanilla Postgres (local tests) and Supabase.

-- ---------------------------------------------------------------------------
-- Roles (no-ops on Supabase, required for local Postgres tests)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pgcrypto in the extensions schema (Supabase default; created locally too)
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
DECLARE
  v_schema text;
BEGIN
  SELECT n.nspname
    INTO v_schema
    FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'pgcrypto';

  IF v_schema IS NULL THEN
    CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
  ELSIF v_schema <> 'extensions' THEN
    ALTER EXTENSION pgcrypto SET SCHEMA extensions;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bills (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft',
  subtotal_cents integer NOT NULL,
  tip_type text NOT NULL DEFAULT 'percent',
  tip_value integer NOT NULL DEFAULT 0,
  printed_total_cents integer,
  auto_grat_cents integer NOT NULL DEFAULT 0,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT bills_slug_entropy CHECK (pg_catalog.char_length(slug) >= 22),
  CONSTRAINT bills_status_check CHECK (status IN ('draft', 'shared')),
  CONSTRAINT bills_tip_type_check CHECK (tip_type IN ('percent', 'cents')),
  CONSTRAINT bills_subtotal_nonneg CHECK (subtotal_cents >= 0),
  CONSTRAINT bills_tip_value_nonneg CHECK (tip_value >= 0),
  CONSTRAINT bills_auto_grat_nonneg CHECK (auto_grat_cents >= 0),
  CONSTRAINT bills_version_positive CHECK (version >= 1)
);

CREATE TABLE IF NOT EXISTS public.bill_secrets (
  bill_id uuid PRIMARY KEY REFERENCES public.bills (id) ON DELETE CASCADE,
  payer_token_hash text NOT NULL,
  CONSTRAINT bill_secrets_hash_sha256 CHECK (payer_token_hash ~ '^[0-9a-f]{64}$')
);

CREATE TABLE IF NOT EXISTS public.participants (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills (id) ON DELETE CASCADE,
  name text NOT NULL,
  is_payer boolean NOT NULL DEFAULT false,
  participant_token_hash text,
  added_by_payer boolean NOT NULL DEFAULT false,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT participants_name_present CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) > 0),
  CONSTRAINT participants_token_hash_sha256 CHECK (
    participant_token_hash IS NULL OR participant_token_hash ~ '^[0-9a-f]{64}$'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS participants_one_payer_per_bill
  ON public.participants (bill_id)
  WHERE is_payer;

CREATE INDEX IF NOT EXISTS participants_bill_id_idx ON public.participants (bill_id);

CREATE TABLE IF NOT EXISTS public.items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills (id) ON DELETE CASCADE,
  position integer NOT NULL,
  name text NOT NULL,
  quantity integer NOT NULL,
  line_total_cents integer NOT NULL,
  kind text NOT NULL DEFAULT 'item',
  tax_category text,
  parent_item_id uuid,
  unsure boolean NOT NULL DEFAULT false,
  confirmed_by_payer boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT items_quantity_positive CHECK (quantity >= 1),
  CONSTRAINT items_kind_check CHECK (kind IN ('item', 'discount')),
  CONSTRAINT items_tax_category_check CHECK (
    tax_category IS NULL OR tax_category IN ('food', 'liquor', 'other')
  ),
  CONSTRAINT items_bill_id_id_unique UNIQUE (bill_id, id),
  CONSTRAINT items_parent_same_bill
    FOREIGN KEY (bill_id, parent_item_id)
    REFERENCES public.items (bill_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS items_bill_id_idx ON public.items (bill_id);
CREATE INDEX IF NOT EXISTS items_parent_item_id_idx ON public.items (parent_item_id);

CREATE TABLE IF NOT EXISTS public.charges (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills (id) ON DELETE CASCADE,
  kind text NOT NULL,
  label text NOT NULL,
  amount_cents integer NOT NULL,
  applies_to text NOT NULL DEFAULT 'all',
  applies_to_item_id uuid,
  unsure boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT charges_kind_check CHECK (
    kind IN ('tax', 'fee', 'service_charge', 'auto_grat', 'discount')
  ),
  CONSTRAINT charges_amount_nonneg CHECK (amount_cents >= 0),
  CONSTRAINT charges_applies_to_check CHECK (
    applies_to IN ('all', 'food', 'liquor', 'item')
  ),
  CONSTRAINT charges_item_target CHECK (
    (applies_to = 'item' AND applies_to_item_id IS NOT NULL)
    OR (applies_to <> 'item' AND applies_to_item_id IS NULL)
  ),
  CONSTRAINT charges_item_same_bill
    FOREIGN KEY (bill_id, applies_to_item_id)
    REFERENCES public.items (bill_id, id)
    ON DELETE SET NULL (applies_to_item_id)
);

CREATE INDEX IF NOT EXISTS charges_bill_id_idx ON public.charges (bill_id);

CREATE TABLE IF NOT EXISTS public.item_claims (
  item_id uuid NOT NULL REFERENCES public.items (id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (item_id, participant_id)
);

CREATE TABLE IF NOT EXISTS public.covers (
  bill_id uuid NOT NULL REFERENCES public.bills (id) ON DELETE CASCADE,
  coverer_id uuid NOT NULL REFERENCES public.participants (id) ON DELETE CASCADE,
  covered_id uuid NOT NULL REFERENCES public.participants (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (bill_id, coverer_id, covered_id),
  CONSTRAINT covers_no_self CHECK (coverer_id <> covered_id)
);

CREATE TABLE IF NOT EXISTS public.bill_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills (id) ON DELETE CASCADE,
  actor_participant_id uuid REFERENCES public.participants (id) ON DELETE SET NULL,
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS bill_events_bill_id_idx ON public.bill_events (bill_id, created_at);

CREATE TABLE IF NOT EXISTS public.scan_usage (
  day date NOT NULL,
  scope text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope),
  CONSTRAINT scan_usage_count_nonneg CHECK (count >= 0),
  CONSTRAINT scan_usage_scope_check CHECK (
    scope = 'global' OR scope LIKE 'ip:%'
  )
);

-- ---------------------------------------------------------------------------
-- Zero-auth lockdown: RLS on, no policies, no table grants
-- ---------------------------------------------------------------------------
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.covers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.bills FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.bill_secrets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.items FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.charges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.item_claims FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.covers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.bill_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.scan_usage FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Append-only history (FR-34)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bill_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'bill_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS bill_events_no_update_delete ON public.bill_events;
CREATE TRIGGER bill_events_no_update_delete
  BEFORE UPDATE OR DELETE ON public.bill_events
  FOR EACH ROW
  EXECUTE FUNCTION public.bill_events_immutable();

DROP TRIGGER IF EXISTS bill_events_no_truncate ON public.bill_events;
CREATE TRIGGER bill_events_no_truncate
  BEFORE TRUNCATE ON public.bill_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.bill_events_immutable();

-- ---------------------------------------------------------------------------
-- Cover rules (FR-12)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.covers_enforce_fr12()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.coverer_id = NEW.covered_id THEN
    RAISE EXCEPTION 'a person cannot cover themselves';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.covers
    WHERE bill_id = NEW.bill_id
      AND covered_id = NEW.coverer_id
  ) THEN
    RAISE EXCEPTION 'a covered person cannot cover someone else';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.covers
    WHERE bill_id = NEW.bill_id
      AND coverer_id = NEW.covered_id
  ) THEN
    RAISE EXCEPTION 'cannot cover a person who is already covering someone else';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS covers_enforce_fr12 ON public.covers;
CREATE TRIGGER covers_enforce_fr12
  BEFORE INSERT ON public.covers
  FOR EACH ROW
  EXECUTE FUNCTION public.covers_enforce_fr12();

-- ---------------------------------------------------------------------------
-- Realtime ping: version only, never bill data or tokens
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.broadcast_bill_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.version IS DISTINCT FROM OLD.version THEN
    BEGIN
      PERFORM realtime.send(
        pg_catalog.jsonb_build_object('version', NEW.version),
        'changed',
        'bill:' || NEW.slug,
        false
      );
    EXCEPTION
      WHEN undefined_function OR invalid_schema_name OR undefined_table THEN
        NULL;
      WHEN OTHERS THEN
        -- Local Postgres has no realtime schema. A missing daily partition on
        -- Supabase must not roll back the bill mutation; clients also poll.
        NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bills_broadcast_changed ON public.bills;
CREATE TRIGGER bills_broadcast_changed
  AFTER UPDATE ON public.bills
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_bill_changed();

-- ---------------------------------------------------------------------------
-- Internal helpers (not granted to clients)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.itemize_sha256(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_value, 'UTF8')),
    'hex'
  );
$$;

CREATE OR REPLACE FUNCTION public.itemize_random_slug()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  -- 16 random bytes = 128 bits, encoded as 22-char base64url without padding.
  SELECT pg_catalog.translate(
    pg_catalog.rtrim(
      pg_catalog.encode(extensions.gen_random_bytes(16), 'base64'),
      '='
    ),
    '+/',
    '-_'
  );
$$;

CREATE OR REPLACE FUNCTION public.itemize_random_token()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.translate(
    pg_catalog.rtrim(
      pg_catalog.encode(
        pg_catalog.decode(
          pg_catalog.replace(
            pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text,
            '-',
            ''
          ),
          'hex'
        ),
        'base64'
      ),
      '='
    ),
    '+/',
    '-_'
  );
$$;

CREATE OR REPLACE FUNCTION public.itemize_lock_bill(p_slug text)
RETURNS public.bills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
BEGIN
  SELECT *
    INTO v_bill
    FROM public.bills
   WHERE slug = p_slug
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bill not found';
  END IF;
  RETURN v_bill;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_require_payer(p_bill_id uuid, p_payer_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hash text;
  v_payer_id uuid;
BEGIN
  IF p_payer_token IS NULL OR pg_catalog.btrim(p_payer_token) = '' THEN
    RAISE EXCEPTION 'payer token required';
  END IF;
  SELECT payer_token_hash
    INTO v_hash
    FROM public.bill_secrets
   WHERE bill_id = p_bill_id;
  IF v_hash IS NULL OR v_hash <> public.itemize_sha256(p_payer_token) THEN
    RAISE EXCEPTION 'invalid payer token';
  END IF;
  SELECT id
    INTO v_payer_id
    FROM public.participants
   WHERE bill_id = p_bill_id
     AND is_payer
     AND removed_at IS NULL;
  IF v_payer_id IS NULL THEN
    RAISE EXCEPTION 'payer participant missing';
  END IF;
  RETURN v_payer_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_require_participant(
  p_bill_id uuid,
  p_participant_token text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_participant_token IS NULL OR pg_catalog.btrim(p_participant_token) = '' THEN
    RAISE EXCEPTION 'participant token required';
  END IF;
  SELECT id
    INTO v_id
    FROM public.participants
   WHERE bill_id = p_bill_id
     AND participant_token_hash = public.itemize_sha256(p_participant_token)
     AND removed_at IS NULL;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'invalid participant token';
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_resolve_actor(
  p_bill_id uuid,
  p_participant_token text,
  p_payer_token text,
  OUT actor_id uuid,
  OUT is_payer boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_payer_token IS NOT NULL AND pg_catalog.btrim(p_payer_token) <> '' THEN
    actor_id := public.itemize_require_payer(p_bill_id, p_payer_token);
    is_payer := true;
    RETURN;
  END IF;
  actor_id := public.itemize_require_participant(p_bill_id, p_participant_token);
  is_payer := false;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_assert_can_act_for(
  p_bill_id uuid,
  p_actor_id uuid,
  p_target_id uuid,
  p_actor_is_payer boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target public.participants;
BEGIN
  SELECT *
    INTO v_target
    FROM public.participants
   WHERE id = p_target_id
     AND bill_id = p_bill_id
     AND removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'participant not found';
  END IF;
  IF p_target_id = p_actor_id THEN
    RETURN;
  END IF;
  -- FR-11a: payer, or anyone covering a name-only diner, may claim for them.
  IF v_target.added_by_payer AND v_target.participant_token_hash IS NULL THEN
    IF p_actor_is_payer THEN
      RETURN;
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.covers
      WHERE bill_id = p_bill_id
        AND coverer_id = p_actor_id
        AND covered_id = p_target_id
    ) THEN
      RETURN;
    END IF;
  END IF;
  RAISE EXCEPTION 'cannot act as another participant';
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_commit(
  p_bill_id uuid,
  p_actor_id uuid,
  p_type text,
  p_payload jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_version bigint;
BEGIN
  UPDATE public.bills
     SET version = version + 1,
         updated_at = pg_catalog.now()
   WHERE id = p_bill_id
   RETURNING version INTO v_version;

  INSERT INTO public.bill_events (bill_id, actor_participant_id, type, payload)
  VALUES (p_bill_id, p_actor_id, p_type, COALESCE(p_payload, '{}'::jsonb));

  RETURN v_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_insert_items(p_bill_id uuid, p_items jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_index integer := 0;
BEGIN
  IF p_items IS NULL THEN
    RETURN;
  END IF;
  IF pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items must be a JSON array';
  END IF;
  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    IF NULLIF(v_item->>'parent_item_id', '') IS NOT NULL AND NOT EXISTS (
      SELECT 1
        FROM public.items
       WHERE id = (v_item->>'parent_item_id')::uuid
         AND bill_id = p_bill_id
    ) THEN
      RAISE EXCEPTION 'parent_item_id must belong to the same bill';
    END IF;
    INSERT INTO public.items (
      bill_id, position, name, quantity, line_total_cents, kind,
      tax_category, parent_item_id, unsure, confirmed_by_payer
    ) VALUES (
      p_bill_id,
      COALESCE((v_item->>'position')::integer, v_index),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'name'), ''), 'Unnamed item'),
      COALESCE((v_item->>'quantity')::integer, 1),
      (v_item->>'line_total_cents')::integer,
      COALESCE(v_item->>'kind', 'item'),
      NULLIF(v_item->>'tax_category', ''),
      NULLIF(v_item->>'parent_item_id', '')::uuid,
      COALESCE((v_item->>'unsure')::boolean, false),
      COALESCE((v_item->>'confirmed_by_payer')::boolean, false)
    );
    v_index := v_index + 1;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_insert_charges(p_bill_id uuid, p_charges jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_charge jsonb;
BEGIN
  IF p_charges IS NULL THEN
    RETURN;
  END IF;
  IF pg_catalog.jsonb_typeof(p_charges) <> 'array' THEN
    RAISE EXCEPTION 'charges must be a JSON array';
  END IF;
  FOR v_charge IN SELECT value FROM pg_catalog.jsonb_array_elements(p_charges)
  LOOP
    IF NULLIF(v_charge->>'applies_to_item_id', '') IS NOT NULL AND NOT EXISTS (
      SELECT 1
        FROM public.items
       WHERE id = (v_charge->>'applies_to_item_id')::uuid
         AND bill_id = p_bill_id
    ) THEN
      RAISE EXCEPTION 'applies_to_item_id must belong to the same bill';
    END IF;
    INSERT INTO public.charges (
      bill_id, kind, label, amount_cents, applies_to, applies_to_item_id, unsure
    ) VALUES (
      p_bill_id,
      v_charge->>'kind',
      COALESCE(NULLIF(pg_catalog.btrim(v_charge->>'label'), ''), 'Charge'),
      (v_charge->>'amount_cents')::integer,
      COALESCE(v_charge->>'applies_to', 'all'),
      NULLIF(v_charge->>'applies_to_item_id', '')::uuid,
      COALESCE((v_charge->>'unsure')::boolean, false)
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.itemize_bill_payload(p_bill_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_payload jsonb;
BEGIN
  SELECT pg_catalog.jsonb_build_object(
    'bill', (
      SELECT pg_catalog.jsonb_build_object(
        'id', b.id,
        'slug', b.slug,
        'status', b.status,
        'subtotal_cents', b.subtotal_cents,
        'tip_type', b.tip_type,
        'tip_value', b.tip_value,
        'printed_total_cents', b.printed_total_cents,
        'auto_grat_cents', b.auto_grat_cents,
        'version', b.version,
        'created_at', b.created_at,
        'updated_at', b.updated_at
      )
      FROM public.bills b
      WHERE b.id = p_bill_id
    ),
    'participants', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', p.id,
          'bill_id', p.bill_id,
          'name', p.name,
          'is_payer', p.is_payer,
          'added_by_payer', p.added_by_payer,
          'removed_at', p.removed_at,
          'created_at', p.created_at
        )
        ORDER BY p.created_at, p.id
      )
      FROM public.participants p
      WHERE p.bill_id = p_bill_id
    ), '[]'::jsonb),
    'items', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', i.id,
          'bill_id', i.bill_id,
          'position', i.position,
          'name', i.name,
          'quantity', i.quantity,
          'line_total_cents', i.line_total_cents,
          'kind', i.kind,
          'tax_category', i.tax_category,
          'parent_item_id', i.parent_item_id,
          'unsure', i.unsure,
          'confirmed_by_payer', i.confirmed_by_payer,
          'created_at', i.created_at
        )
        ORDER BY i.position, i.created_at, i.id
      )
      FROM public.items i
      WHERE i.bill_id = p_bill_id
    ), '[]'::jsonb),
    'charges', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', c.id,
          'bill_id', c.bill_id,
          'kind', c.kind,
          'label', c.label,
          'amount_cents', c.amount_cents,
          'applies_to', c.applies_to,
          'applies_to_item_id', c.applies_to_item_id,
          'unsure', c.unsure,
          'created_at', c.created_at
        )
        ORDER BY c.created_at, c.id
      )
      FROM public.charges c
      WHERE c.bill_id = p_bill_id
    ), '[]'::jsonb),
    'claims', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'item_id', cl.item_id,
          'participant_id', cl.participant_id,
          'created_at', cl.created_at
        )
        ORDER BY cl.created_at, cl.item_id, cl.participant_id
      )
      FROM public.item_claims cl
      JOIN public.items i ON i.id = cl.item_id
      WHERE i.bill_id = p_bill_id
    ), '[]'::jsonb),
    'covers', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'bill_id', cv.bill_id,
          'coverer_id', cv.coverer_id,
          'covered_id', cv.covered_id,
          'created_at', cv.created_at
        )
        ORDER BY cv.created_at, cv.coverer_id, cv.covered_id
      )
      FROM public.covers cv
      WHERE cv.bill_id = p_bill_id
    ), '[]'::jsonb),
    'events', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', e.id,
          'bill_id', e.bill_id,
          'actor_participant_id', e.actor_participant_id,
          'type', e.type,
          'payload', e.payload,
          'created_at', e.created_at
        )
        ORDER BY e.created_at, e.id
      )
      FROM public.bill_events e
      WHERE e.bill_id = p_bill_id
    ), '[]'::jsonb)
  )
  INTO v_payload;
  RETURN v_payload;
END;
$$;

-- ---------------------------------------------------------------------------
-- Public / server RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_bill(
  p_payer_name text,
  p_subtotal_cents integer,
  p_tip_type text DEFAULT 'percent',
  p_tip_value integer DEFAULT 0,
  p_printed_total_cents integer DEFAULT NULL,
  p_auto_grat_cents integer DEFAULT 0,
  p_items jsonb DEFAULT '[]'::jsonb,
  p_charges jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill_id uuid;
  v_slug text;
  v_payer_token text;
  v_payer_id uuid;
BEGIN
  IF p_payer_name IS NULL OR pg_catalog.btrim(p_payer_name) = '' THEN
    RAISE EXCEPTION 'payer name required';
  END IF;
  IF p_subtotal_cents IS NULL OR p_subtotal_cents < 0 THEN
    RAISE EXCEPTION 'subtotal_cents must be a non-negative integer';
  END IF;

  v_slug := public.itemize_random_slug();
  v_payer_token := public.itemize_random_token();

  INSERT INTO public.bills (
    slug, status, subtotal_cents, tip_type, tip_value,
    printed_total_cents, auto_grat_cents, version
  ) VALUES (
    v_slug,
    'draft',
    p_subtotal_cents,
    COALESCE(p_tip_type, 'percent'),
    COALESCE(p_tip_value, 0),
    p_printed_total_cents,
    COALESCE(p_auto_grat_cents, 0),
    1
  )
  RETURNING id INTO v_bill_id;

  INSERT INTO public.bill_secrets (bill_id, payer_token_hash)
  VALUES (v_bill_id, public.itemize_sha256(v_payer_token));

  INSERT INTO public.participants (
    bill_id, name, is_payer, participant_token_hash, added_by_payer
  ) VALUES (
    v_bill_id, pg_catalog.btrim(p_payer_name), true, NULL, false
  )
  RETURNING id INTO v_payer_id;

  PERFORM public.itemize_insert_items(v_bill_id, COALESCE(p_items, '[]'::jsonb));
  PERFORM public.itemize_insert_charges(v_bill_id, COALESCE(p_charges, '[]'::jsonb));

  INSERT INTO public.bill_events (bill_id, actor_participant_id, type, payload)
  VALUES (
    v_bill_id,
    v_payer_id,
    'bill_created',
    pg_catalog.jsonb_build_object('status', 'draft')
  );

  RETURN pg_catalog.jsonb_build_object(
    'slug', v_slug,
    'payer_token', v_payer_token,
    'bill_id', v_bill_id,
    'payer_participant_id', v_payer_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_bill(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill_id uuid;
BEGIN
  SELECT id INTO v_bill_id FROM public.bills WHERE slug = p_slug;
  IF v_bill_id IS NULL THEN
    RAISE EXCEPTION 'bill not found';
  END IF;
  RETURN public.itemize_bill_payload(v_bill_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_bill(p_slug text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_token text;
  v_participant_id uuid;
BEGIN
  IF p_name IS NULL OR pg_catalog.btrim(p_name) = '' THEN
    RAISE EXCEPTION 'name required';
  END IF;
  v_bill := public.itemize_lock_bill(p_slug);
  v_token := public.itemize_random_token();

  INSERT INTO public.participants (
    bill_id, name, is_payer, participant_token_hash, added_by_payer
  ) VALUES (
    v_bill.id, pg_catalog.btrim(p_name), false, public.itemize_sha256(v_token), false
  )
  RETURNING id INTO v_participant_id;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_participant_id,
    'participant_joined',
    pg_catalog.jsonb_build_object('participant_id', v_participant_id, 'name', pg_catalog.btrim(p_name))
  );

  RETURN pg_catalog.jsonb_build_object(
    'participant_id', v_participant_id,
    'participant_token', v_token
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.add_participant(
  p_slug text,
  p_payer_token text,
  p_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
  v_participant_id uuid;
BEGIN
  IF p_name IS NULL OR pg_catalog.btrim(p_name) = '' THEN
    RAISE EXCEPTION 'name required';
  END IF;
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);

  INSERT INTO public.participants (
    bill_id, name, is_payer, participant_token_hash, added_by_payer
  ) VALUES (
    v_bill.id, pg_catalog.btrim(p_name), false, NULL, true
  )
  RETURNING id INTO v_participant_id;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'participant_added',
    pg_catalog.jsonb_build_object('participant_id', v_participant_id, 'name', pg_catalog.btrim(p_name))
  );

  RETURN pg_catalog.jsonb_build_object('participant_id', v_participant_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_participant(
  p_slug text,
  p_payer_token text,
  p_participant_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
  v_target public.participants;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);

  SELECT * INTO v_target
    FROM public.participants
   WHERE id = p_participant_id
     AND bill_id = v_bill.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'participant not found';
  END IF;
  IF v_target.is_payer THEN
    RAISE EXCEPTION 'cannot remove the payer';
  END IF;
  IF v_target.removed_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('removed', true, 'participant_id', p_participant_id);
  END IF;

  UPDATE public.participants
     SET removed_at = pg_catalog.now()
   WHERE id = p_participant_id;

  DELETE FROM public.item_claims WHERE participant_id = p_participant_id;
  DELETE FROM public.covers
   WHERE bill_id = v_bill.id
     AND (coverer_id = p_participant_id OR covered_id = p_participant_id);

  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'participant_removed',
    pg_catalog.jsonb_build_object('participant_id', p_participant_id)
  );

  RETURN pg_catalog.jsonb_build_object('removed', true, 'participant_id', p_participant_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_items(
  p_slug text,
  p_payer_token text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);
  DELETE FROM public.items WHERE bill_id = v_bill.id;
  PERFORM public.itemize_insert_items(v_bill.id, p_items);
  UPDATE public.items
     SET confirmed_by_payer = true
   WHERE bill_id = v_bill.id;
  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'items_edited',
    pg_catalog.jsonb_build_object('item_count', pg_catalog.jsonb_array_length(COALESCE(p_items, '[]'::jsonb)))
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_charges(
  p_slug text,
  p_payer_token text,
  p_charges jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
  v_auto integer;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);
  DELETE FROM public.charges WHERE bill_id = v_bill.id;
  PERFORM public.itemize_insert_charges(v_bill.id, p_charges);
  SELECT COALESCE(SUM(amount_cents), 0)
    INTO v_auto
    FROM public.charges
   WHERE bill_id = v_bill.id
     AND kind = 'auto_grat';
  UPDATE public.bills SET auto_grat_cents = v_auto WHERE id = v_bill.id;
  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'charges_edited',
    pg_catalog.jsonb_build_object('charge_count', pg_catalog.jsonb_array_length(COALESCE(p_charges, '[]'::jsonb)))
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_tip(
  p_slug text,
  p_payer_token text,
  p_tip_type text,
  p_tip_value integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
BEGIN
  IF p_tip_type NOT IN ('percent', 'cents') THEN
    RAISE EXCEPTION 'tip_type must be percent or cents';
  END IF;
  IF p_tip_value IS NULL OR p_tip_value < 0 THEN
    RAISE EXCEPTION 'tip_value must be a non-negative integer';
  END IF;
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);
  UPDATE public.bills
     SET tip_type = p_tip_type,
         tip_value = p_tip_value
   WHERE id = v_bill.id;
  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'tip_set',
    pg_catalog.jsonb_build_object('tip_type', p_tip_type, 'tip_value', p_tip_value)
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.share_bill(p_slug text, p_payer_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_payer_id uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  v_payer_id := public.itemize_require_payer(v_bill.id, p_payer_token);
  UPDATE public.bills SET status = 'shared' WHERE id = v_bill.id;
  PERFORM public.itemize_commit(
    v_bill.id,
    v_payer_id,
    'bill_shared',
    pg_catalog.jsonb_build_object('status', 'shared')
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_item(
  p_slug text,
  p_item_id uuid,
  p_participant_id uuid DEFAULT NULL,
  p_participant_token text DEFAULT NULL,
  p_payer_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_actor uuid;
  v_is_payer boolean;
  v_target uuid;
  v_item public.items;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  SELECT actor_id, is_payer INTO v_actor, v_is_payer
    FROM public.itemize_resolve_actor(v_bill.id, p_participant_token, p_payer_token);
  v_target := COALESCE(p_participant_id, v_actor);
  PERFORM public.itemize_assert_can_act_for(v_bill.id, v_actor, v_target, v_is_payer);

  SELECT * INTO v_item
    FROM public.items
   WHERE id = p_item_id
     AND bill_id = v_bill.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'item not found';
  END IF;
  IF EXISTS (SELECT 1 FROM public.items WHERE parent_item_id = v_item.id) THEN
    RAISE EXCEPTION 'claim the expanded units, not the original line';
  END IF;

  INSERT INTO public.item_claims (item_id, participant_id)
  VALUES (p_item_id, v_target)
  ON CONFLICT (item_id, participant_id) DO NOTHING;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_actor,
    'item_claimed',
    pg_catalog.jsonb_build_object('item_id', p_item_id, 'participant_id', v_target)
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_item(
  p_slug text,
  p_item_id uuid,
  p_participant_id uuid DEFAULT NULL,
  p_participant_token text DEFAULT NULL,
  p_payer_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_actor uuid;
  v_is_payer boolean;
  v_target uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  SELECT actor_id, is_payer INTO v_actor, v_is_payer
    FROM public.itemize_resolve_actor(v_bill.id, p_participant_token, p_payer_token);
  v_target := COALESCE(p_participant_id, v_actor);
  PERFORM public.itemize_assert_can_act_for(v_bill.id, v_actor, v_target, v_is_payer);

  DELETE FROM public.item_claims
   WHERE item_id = p_item_id
     AND participant_id = v_target;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_actor,
    'item_left',
    pg_catalog.jsonb_build_object('item_id', p_item_id, 'participant_id', v_target)
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cover_participant(
  p_slug text,
  p_covered_id uuid,
  p_coverer_id uuid DEFAULT NULL,
  p_participant_token text DEFAULT NULL,
  p_payer_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_actor uuid;
  v_is_payer boolean;
  v_coverer uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  SELECT actor_id, is_payer INTO v_actor, v_is_payer
    FROM public.itemize_resolve_actor(v_bill.id, p_participant_token, p_payer_token);
  v_coverer := COALESCE(p_coverer_id, v_actor);
  PERFORM public.itemize_assert_can_act_for(v_bill.id, v_actor, v_coverer, v_is_payer);

  IF NOT EXISTS (
    SELECT 1 FROM public.participants
     WHERE id = p_covered_id AND bill_id = v_bill.id AND removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'covered participant not found';
  END IF;

  INSERT INTO public.covers (bill_id, coverer_id, covered_id)
  VALUES (v_bill.id, v_coverer, p_covered_id)
  ON CONFLICT (bill_id, coverer_id, covered_id) DO NOTHING;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_actor,
    'participant_covered',
    pg_catalog.jsonb_build_object('coverer_id', v_coverer, 'covered_id', p_covered_id)
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.uncover_participant(
  p_slug text,
  p_covered_id uuid,
  p_coverer_id uuid DEFAULT NULL,
  p_participant_token text DEFAULT NULL,
  p_payer_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_actor uuid;
  v_is_payer boolean;
  v_coverer uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  SELECT actor_id, is_payer INTO v_actor, v_is_payer
    FROM public.itemize_resolve_actor(v_bill.id, p_participant_token, p_payer_token);
  v_coverer := COALESCE(p_coverer_id, v_actor);
  PERFORM public.itemize_assert_can_act_for(v_bill.id, v_actor, v_coverer, v_is_payer);

  DELETE FROM public.covers
   WHERE bill_id = v_bill.id
     AND coverer_id = v_coverer
     AND covered_id = p_covered_id;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_actor,
    'participant_uncovered',
    pg_catalog.jsonb_build_object('coverer_id', v_coverer, 'covered_id', p_covered_id)
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.expand_item(
  p_slug text,
  p_item_id uuid,
  p_participant_token text DEFAULT NULL,
  p_payer_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_actor uuid;
  v_is_payer boolean;
  v_item public.items;
  v_abs integer;
  v_base integer;
  v_leftover integer;
  v_sign integer;
  v_index integer;
  v_extra integer;
  v_unit_cents integer;
  v_child_id uuid;
BEGIN
  v_bill := public.itemize_lock_bill(p_slug);
  SELECT actor_id, is_payer INTO v_actor, v_is_payer
    FROM public.itemize_resolve_actor(v_bill.id, p_participant_token, p_payer_token);

  SELECT * INTO v_item
    FROM public.items
   WHERE id = p_item_id
     AND bill_id = v_bill.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'item not found';
  END IF;
  IF v_item.parent_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'unit rows cannot be expanded again';
  END IF;
  IF v_item.quantity <= 1 THEN
    RAISE EXCEPTION 'only multi-quantity lines can be expanded';
  END IF;
  IF EXISTS (SELECT 1 FROM public.items WHERE parent_item_id = v_item.id) THEN
    RAISE EXCEPTION 'item is already expanded';
  END IF;

  -- Same leftover-cent rule as src/core/split/expand.ts (FR-10).
  v_sign := CASE WHEN v_item.line_total_cents < 0 THEN -1 ELSE 1 END;
  v_abs := pg_catalog.abs(v_item.line_total_cents);
  v_base := v_abs / v_item.quantity;
  v_leftover := v_abs - (v_base * v_item.quantity);

  FOR v_index IN 0 .. (v_item.quantity - 1)
  LOOP
    v_extra := CASE WHEN v_leftover > 0 THEN 1 ELSE 0 END;
    v_leftover := v_leftover - v_extra;
    v_unit_cents := v_sign * (v_base + v_extra);
    INSERT INTO public.items (
      bill_id, position, name, quantity, line_total_cents, kind,
      tax_category, parent_item_id, unsure, confirmed_by_payer
    ) VALUES (
      v_bill.id,
      v_item.position,
      v_item.name,
      1,
      v_unit_cents,
      v_item.kind,
      v_item.tax_category,
      v_item.id,
      v_item.unsure,
      v_item.confirmed_by_payer
    )
    RETURNING id INTO v_child_id;

    INSERT INTO public.item_claims (item_id, participant_id)
    SELECT v_child_id, participant_id
      FROM public.item_claims
     WHERE item_id = v_item.id
    ON CONFLICT (item_id, participant_id) DO NOTHING;
  END LOOP;

  DELETE FROM public.item_claims WHERE item_id = v_item.id;

  PERFORM public.itemize_commit(
    v_bill.id,
    v_actor,
    'item_expanded',
    pg_catalog.jsonb_build_object(
      'item_id', v_item.id,
      'quantity', v_item.quantity,
      'line_total_cents', v_item.line_total_cents
    )
  );
  RETURN public.itemize_bill_payload(v_bill.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_scan_quota(
  p_ip_hash text,
  p_hourly_limit integer,
  p_daily_cap integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day date := (pg_catalog.timezone('UTC', pg_catalog.now()))::date;
  v_hour text := pg_catalog.to_char(pg_catalog.timezone('UTC', pg_catalog.now()), 'HH24');
  v_scope text;
  v_ip_count integer;
  v_global_count integer;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ip hash must be a sha256 hex digest';
  END IF;
  IF p_hourly_limit IS NULL OR p_hourly_limit < 1 OR p_daily_cap IS NULL OR p_daily_cap < 1 THEN
    RAISE EXCEPTION 'scan limits must be positive integers';
  END IF;

  v_scope := 'ip:' || p_ip_hash || ':' || v_hour;

  INSERT INTO public.scan_usage (day, scope, count)
  VALUES (v_day, v_scope, 1)
  ON CONFLICT (day, scope) DO UPDATE
    SET count = public.scan_usage.count + 1
    WHERE public.scan_usage.count < p_hourly_limit
  RETURNING count INTO v_ip_count;

  IF v_ip_count IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'allowed', false,
      'reason', 'ip_hourly_limit'
    );
  END IF;

  INSERT INTO public.scan_usage (day, scope, count)
  VALUES (v_day, 'global', 1)
  ON CONFLICT (day, scope) DO UPDATE
    SET count = public.scan_usage.count + 1
    WHERE public.scan_usage.count < p_daily_cap
  RETURNING count INTO v_global_count;

  IF v_global_count IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'allowed', false,
      'reason', 'daily_cap',
      'ip_count', v_ip_count
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'allowed', true,
    'ip_count', v_ip_count,
    'global_count', v_global_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_scan_usage()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.scan_usage
   WHERE day < ((pg_catalog.timezone('UTC', pg_catalog.now()))::date - 7);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- ---------------------------------------------------------------------------
-- Function grants: revoke PUBLIC and the direct anon/authenticated defaults
-- that Supabase applies, then grant only the intended RPCs.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.bill_events_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.covers_enforce_fr12() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.broadcast_bill_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_sha256(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_random_slug() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_random_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_lock_bill(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_require_payer(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_require_participant(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_resolve_actor(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_assert_can_act_for(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_commit(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_insert_items(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_insert_charges(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.itemize_bill_payload(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_bill(text, integer, text, integer, integer, integer, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_bill(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_bill(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_participant(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_participant(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.edit_items(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.edit_charges(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_tip(text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.share_bill(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_item(text, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_item(text, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cover_participant(text, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.uncover_participant(text, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expand_item(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_scan_quota(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_scan_usage() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_bill(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_bill(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_participant(text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_participant(text, text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_items(text, text, jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_charges(text, text, jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_tip(text, text, text, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.share_bill(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_item(text, uuid, uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.leave_item(text, uuid, uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cover_participant(text, uuid, uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.uncover_participant(text, uuid, uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expand_item(text, uuid, text, text) TO anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_bill(text, integer, text, integer, integer, integer, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_scan_quota(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_scan_usage() TO service_role;
