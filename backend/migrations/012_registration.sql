ALTER TABLE profiles ADD COLUMN rules_accepted_at timestamptz;
-- A profile without a nickname previously displayed no public identity.
UPDATE posts SET profile_id=NULL WHERE profile_id IN
  (SELECT owner_id FROM profiles WHERE nickname IS NULL OR btrim(nickname)='');
