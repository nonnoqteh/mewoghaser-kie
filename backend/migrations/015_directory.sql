-- Existing members did not opt into an aggregated history.
ALTER TABLE profiles ADD COLUMN locked boolean NOT NULL DEFAULT true;
CREATE INDEX profile_name_pairs ON profiles USING gin(story_pairs(story_fold(nickname)))
  WHERE nickname IS NOT NULL AND rules_accepted_at IS NOT NULL;
