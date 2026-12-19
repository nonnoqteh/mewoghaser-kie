CREATE TABLE support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  request_key uuid NOT NULL,
  topic text NOT NULL CHECK (topic IN ('bug','idea','other')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1500),
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp()),
  reply text CHECK (length(reply) BETWEEN 1 AND 900),
  replied_at timestamptz,
  UNIQUE(owner_id,request_key),
  CHECK ((reply IS NULL) = (replied_at IS NULL))
);
CREATE INDEX support_owner ON support_messages(owner_id,created_at,id);
CREATE INDEX support_queue ON support_messages(created_at,id) WHERE reply IS NULL;
CREATE INDEX support_expiry ON support_messages(created_at);
