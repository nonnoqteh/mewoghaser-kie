ALTER TABLE posts DROP CONSTRAINT posts_category_check,
  ADD CONSTRAINT posts_category_check CHECK (
    category IN ('رابطه فعلی','شکست عشقی','کراش','دوراهی رابطه','دوستی','خانواده','ازدواج','نامزدی','خیانت','جدایی','رابطه از راه دور','حسادت','اعتماد','محل کار','دانشگاه','فضای مجازی')
    OR (hidden AND category='[حذف شده]' AND body='[حذف شده]' AND profile_id IS NULL)
  );

ALTER TABLE posts ADD COLUMN views integer NOT NULL DEFAULT 0;
CREATE TABLE story_impressions (
  day date NOT NULL,
  digest text NOT NULL,
  PRIMARY KEY(day,digest)
);
CREATE INDEX stories_by_views ON posts (views DESC,created_at DESC,id DESC) WHERE story_id IS NULL AND NOT hidden;
CREATE INDEX stories_by_likes ON posts (likes DESC,created_at DESC,id DESC) WHERE story_id IS NULL AND NOT hidden;
CREATE INDEX stories_by_child_count ON posts (child_count DESC,created_at DESC,id DESC) WHERE story_id IS NULL AND NOT hidden;
