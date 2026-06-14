CREATE TABLE IF NOT EXISTS user_preferences (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL DEFAULT '',
  bio VARCHAR(200) NOT NULL DEFAULT '',
  default_practice_mode VARCHAR(40) NOT NULL DEFAULT 'sequential',
  default_practice_run_mode VARCHAR(20) NOT NULL DEFAULT 'normal',
  default_batch_size INT NOT NULL DEFAULT 20,
  skip_mastered_by_default TINYINT(1) NOT NULL DEFAULT 0,
  auto_advance_on_correct TINYINT(1) NOT NULL DEFAULT 0,
  reveal_answer_on_wrong TINYINT(1) NOT NULL DEFAULT 1,
  daily_study_minutes INT NOT NULL DEFAULT 120,
  review_task_intensity VARCHAR(20) NOT NULL DEFAULT 'standard',
  review_study_mode VARCHAR(20) NOT NULL DEFAULT 'answer',
  default_exam_question_count INT NOT NULL DEFAULT 60,
  default_exam_duration_minutes INT NOT NULL DEFAULT 90,
  enable_daily_reminder TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_preferences_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
