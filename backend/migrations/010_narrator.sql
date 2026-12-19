-- Existing stories have no inferred narrator. Comments never carry this field.
ALTER TABLE posts ADD COLUMN narrator text
  CHECK (narrator IS NULL OR (story_id IS NULL AND narrator IN ('GIRL','BOY','OBSERVER')));
