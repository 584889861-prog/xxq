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
