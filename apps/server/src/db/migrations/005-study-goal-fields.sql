ALTER TABLE study_plans
  ADD COLUMN IF NOT EXISTS exam_name VARCHAR(120) NOT NULL DEFAULT 'HCIP-Security' AFTER user_id,
  ADD COLUMN IF NOT EXISTS question_bank_id BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER exam_name,
  ADD COLUMN IF NOT EXISTS total_questions INT NOT NULL DEFAULT 910 AFTER reminder_time,
  ADD COLUMN IF NOT EXISTS daily_minutes_weekday INT NOT NULL DEFAULT 120 AFTER total_questions,
  ADD COLUMN IF NOT EXISTS daily_minutes_weekend INT NOT NULL DEFAULT 180 AFTER daily_minutes_weekday,
  ADD COLUMN IF NOT EXISTS base_level VARCHAR(20) NOT NULL DEFAULT 'zero' AFTER daily_minutes_weekend,
  ADD COLUMN IF NOT EXISTS plan_intensity VARCHAR(20) NOT NULL DEFAULT 'standard' AFTER base_level,
  ADD COLUMN IF NOT EXISTS second_round TINYINT(1) NOT NULL DEFAULT 0 AFTER plan_intensity,
  ADD COLUMN IF NOT EXISTS mock_exam_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER second_round;
