CREATE DATABASE IF NOT EXISTS xqq_study CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'xqq_study'@'127.0.0.1' IDENTIFIED BY 'replace-with-database-password';
GRANT ALL PRIVILEGES ON xqq_study.* TO 'xqq_study'@'127.0.0.1';
FLUSH PRIVILEGES;
