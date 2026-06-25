ALTER TABLE exam_sessions
  ADD COLUMN IF NOT EXISTS question_types LONGTEXT NULL AFTER question_ids,
  ADD COLUMN IF NOT EXISTS question_type_points LONGTEXT NULL AFTER question_types;
