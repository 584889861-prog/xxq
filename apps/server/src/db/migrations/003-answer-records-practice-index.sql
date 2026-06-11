ALTER TABLE answer_records
  ADD INDEX idx_answer_records_user_source_question (user_id, source, question_id);
