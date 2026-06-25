CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS question_banks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exam_id INT NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  source_url TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chapters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS knowledge_points (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  chapter_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  UNIQUE KEY uk_knowledge_points_chapter_name (chapter_id, name),
  CONSTRAINT fk_knowledge_points_chapter FOREIGN KEY (chapter_id) REFERENCES chapters (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS questions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  bank_id BIGINT UNSIGNED NOT NULL,
  question_number INT NOT NULL,
  type VARCHAR(20) NOT NULL,
  question_text TEXT NOT NULL,
  question_html MEDIUMTEXT NOT NULL,
  reference_answer TEXT NOT NULL,
  answer_text MEDIUMTEXT NOT NULL,
  answer_html MEDIUMTEXT NOT NULL,
  explanation MEDIUMTEXT NOT NULL,
  explanation_html MEDIUMTEXT NOT NULL,
  answer_constraint VARCHAR(120) NULL,
  chapter_id BIGINT UNSIGNED NOT NULL,
  knowledge_point_id BIGINT UNSIGNED NOT NULL,
  difficulty VARCHAR(20) NOT NULL,
  source_type VARCHAR(40) NOT NULL DEFAULT '章节题',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_questions_bank_number (bank_id, question_number),
  KEY idx_questions_type (type),
  KEY idx_questions_chapter (chapter_id),
  KEY idx_questions_knowledge_point (knowledge_point_id),
  KEY idx_questions_difficulty (difficulty),
  CONSTRAINT fk_questions_bank FOREIGN KEY (bank_id) REFERENCES question_banks (id),
  CONSTRAINT fk_questions_chapter FOREIGN KEY (chapter_id) REFERENCES chapters (id),
  CONSTRAINT fk_questions_knowledge_point FOREIGN KEY (knowledge_point_id) REFERENCES knowledge_points (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_options (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  question_id BIGINT UNSIGNED NOT NULL,
  option_key VARCHAR(20) NOT NULL,
  option_text MEDIUMTEXT NOT NULL,
  option_html MEDIUMTEXT NOT NULL,
  is_reference TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL,
  UNIQUE KEY uk_question_options_question_key (question_id, option_key),
  CONSTRAINT fk_question_options_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  question_id BIGINT UNSIGNED NOT NULL,
  field_name VARCHAR(80) NOT NULL,
  url TEXT NOT NULL,
  relative_path VARCHAR(255) NOT NULL,
  local_path TEXT NULL,
  public_path VARCHAR(255) NOT NULL,
  KEY idx_question_images_question (question_id),
  CONSTRAINT fk_question_images_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE question_images
  ADD COLUMN IF NOT EXISTS local_path TEXT NULL AFTER relative_path;

CREATE TABLE IF NOT EXISTS question_tags (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_tag_map (
  question_id BIGINT UNSIGNED NOT NULL,
  tag_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (question_id, tag_id),
  CONSTRAINT fk_question_tag_map_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE,
  CONSTRAINT fk_question_tag_map_tag FOREIGN KEY (tag_id) REFERENCES question_tags (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_question_state (
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  is_favorite TINYINT(1) NOT NULL DEFAULT 0,
  is_important TINYINT(1) NOT NULL DEFAULT 0,
  mastery VARCHAR(20) NULL,
  review_level INT NOT NULL DEFAULT 0,
  next_review_at DATETIME NULL,
  wrong_count INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  answered_count INT NOT NULL DEFAULT 0,
  last_answered_at DATETIME NULL,
  PRIMARY KEY (user_id, question_id),
  KEY idx_user_question_state_favorite (user_id, is_favorite),
  CONSTRAINT fk_user_question_state_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_question_state_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS practice_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  mode VARCHAR(40) NOT NULL,
  question_ids LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_practice_sessions_user (user_id, created_at),
  CONSTRAINT fk_practice_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS answer_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  session_id BIGINT UNSIGNED NULL,
  source VARCHAR(20) NOT NULL,
  submitted_answer LONGTEXT NOT NULL,
  is_correct TINYINT(1) NOT NULL,
  elapsed_seconds INT NOT NULL DEFAULT 0,
  answered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_answer_records_user_time (user_id, answered_at),
  KEY idx_answer_records_user_source_question (user_id, source, question_id),
  KEY idx_answer_records_question (question_id),
  CONSTRAINT fk_answer_records_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_answer_records_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE,
  CONSTRAINT fk_answer_records_session FOREIGN KEY (session_id) REFERENCES practice_sessions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_ids LONGTEXT NOT NULL,
  question_types LONGTEXT NULL,
  question_type_points LONGTEXT NULL,
  duration_minutes INT NOT NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at DATETIME NULL,
  score INT NULL,
  correct_count INT NULL,
  total_questions INT NOT NULL,
  elapsed_seconds INT NULL,
  wrong_question_ids LONGTEXT NULL,
  KEY idx_exam_sessions_user_time (user_id, started_at),
  CONSTRAINT fk_exam_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_plans (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  exam_name VARCHAR(120) NOT NULL DEFAULT 'HCIP-Security',
  question_bank_id BIGINT UNSIGNED NOT NULL DEFAULT 1,
  exam_date DATE NOT NULL,
  daily_goal INT NOT NULL,
  target_score INT NOT NULL DEFAULT 85,
  reminder_time VARCHAR(10) NULL,
  total_questions INT NOT NULL DEFAULT 910,
  daily_minutes_weekday INT NOT NULL DEFAULT 120,
  daily_minutes_weekend INT NOT NULL DEFAULT 180,
  base_level VARCHAR(20) NOT NULL DEFAULT 'zero',
  plan_intensity VARCHAR(20) NOT NULL DEFAULT 'standard',
  second_round TINYINT(1) NOT NULL DEFAULT 0,
  mock_exam_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_study_plans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE study_plans
  ADD COLUMN IF NOT EXISTS exam_name VARCHAR(120) NOT NULL DEFAULT 'HCIP-Security' AFTER user_id,
  ADD COLUMN IF NOT EXISTS question_bank_id BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER exam_name,
  ADD COLUMN IF NOT EXISTS target_score INT NOT NULL DEFAULT 85 AFTER daily_goal,
  ADD COLUMN IF NOT EXISTS total_questions INT NOT NULL DEFAULT 910 AFTER reminder_time,
  ADD COLUMN IF NOT EXISTS daily_minutes_weekday INT NOT NULL DEFAULT 120 AFTER total_questions,
  ADD COLUMN IF NOT EXISTS daily_minutes_weekend INT NOT NULL DEFAULT 180 AFTER daily_minutes_weekday,
  ADD COLUMN IF NOT EXISTS base_level VARCHAR(20) NOT NULL DEFAULT 'zero' AFTER daily_minutes_weekend,
  ADD COLUMN IF NOT EXISTS plan_intensity VARCHAR(20) NOT NULL DEFAULT 'standard' AFTER base_level,
  ADD COLUMN IF NOT EXISTS second_round TINYINT(1) NOT NULL DEFAULT 0 AFTER plan_intensity,
  ADD COLUMN IF NOT EXISTS mock_exam_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER second_round;

CREATE TABLE IF NOT EXISTS daily_tasks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  task_date DATE NOT NULL,
  task_type VARCHAR(40) NOT NULL,
  question_count INT NOT NULL DEFAULT 0,
  completed_count INT NOT NULL DEFAULT 0,
  estimated_minutes INT NOT NULL DEFAULT 0,
  priority VARCHAR(20) NOT NULL DEFAULT 'medium',
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_daily_tasks_user_date_type (user_id, task_date, task_type),
  KEY idx_daily_tasks_user_date (user_id, task_date),
  CONSTRAINT fk_daily_tasks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_task_questions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  daily_task_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  answer_result VARCHAR(20) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_daily_task_questions_task_question (daily_task_id, question_id),
  KEY idx_daily_task_questions_task_order (daily_task_id, sort_order),
  CONSTRAINT fk_daily_task_questions_task FOREIGN KEY (daily_task_id) REFERENCES daily_tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_daily_task_questions_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_notes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_question_notes_user_question (user_id, question_id),
  CONSTRAINT fk_question_notes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_question_notes_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_feedback (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_question_feedback_user_question (user_id, question_id),
  CONSTRAINT fk_question_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_question_feedback_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_comments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_question_comments_user_question (user_id, question_id),
  CONSTRAINT fk_question_comments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_question_comments_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_answers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exam_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  submitted_answer LONGTEXT NOT NULL,
  is_correct TINYINT(1) NOT NULL,
  elapsed_seconds INT NOT NULL DEFAULT 0,
  UNIQUE KEY uk_exam_answers_exam_question (exam_id, question_id),
  CONSTRAINT fk_exam_answers_exam FOREIGN KEY (exam_id) REFERENCES exam_sessions (id) ON DELETE CASCADE,
  CONSTRAINT fk_exam_answers_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wrong_reason_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  question_id BIGINT UNSIGNED NOT NULL,
  answer_record_id BIGINT UNSIGNED NULL,
  reason_type VARCHAR(32) NOT NULL,
  reason_source VARCHAR(32) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_wrong_reason_records_user_question (user_id, question_id, created_at),
  KEY idx_wrong_reason_records_answer (answer_record_id),
  CONSTRAINT fk_wrong_reason_records_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_wrong_reason_records_question FOREIGN KEY (question_id) REFERENCES questions (id) ON DELETE CASCADE,
  CONSTRAINT fk_wrong_reason_records_answer FOREIGN KEY (answer_record_id) REFERENCES answer_records (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
