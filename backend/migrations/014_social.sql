ALTER TABLE profiles ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
CREATE TABLE connections (
  source uuid REFERENCES profiles(owner_id) ON DELETE CASCADE,
  target uuid REFERENCES profiles(owner_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('follow','block')),
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(source,target),
  CHECK(source<>target)
);
CREATE INDEX connections_incoming ON connections(target,kind,created_at DESC);
CREATE INDEX connections_outgoing ON connections(source,kind,created_at DESC);
CREATE FUNCTION separated(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM connections WHERE kind='block'
 AND ((source=a AND target=b) OR (source=b AND target=a)))
$$;
CREATE FUNCTION follows(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM connections WHERE kind='follow' AND source=a AND target=b)
$$;
ALTER TABLE reports ADD COLUMN account_report boolean NOT NULL DEFAULT false;
ALTER TABLE reports DROP CONSTRAINT reports_post_id_reporter_id_key,
 ADD UNIQUE(post_id,reporter_id,account_report);
