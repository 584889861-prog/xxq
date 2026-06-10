ALTER TABLE questions
  ADD COLUMN IF NOT EXISTS source_type VARCHAR(40) NOT NULL DEFAULT '章节题' AFTER difficulty;

ALTER TABLE user_question_state
  ADD COLUMN IF NOT EXISTS is_important TINYINT(1) NOT NULL DEFAULT 0 AFTER is_favorite,
  ADD COLUMN IF NOT EXISTS review_level INT NOT NULL DEFAULT 0 AFTER mastery,
  ADD COLUMN IF NOT EXISTS next_review_at DATETIME NULL AFTER review_level;

ALTER TABLE question_images
  ADD COLUMN IF NOT EXISTS local_path TEXT NULL AFTER relative_path;

CREATE TABLE IF NOT EXISTS study_plans (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  exam_date DATE NOT NULL,
  daily_goal INT NOT NULL,
  target_score INT NOT NULL DEFAULT 85,
  reminder_time VARCHAR(10) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_study_plans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE study_plans
  ADD COLUMN IF NOT EXISTS target_score INT NOT NULL DEFAULT 85 AFTER daily_goal;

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
