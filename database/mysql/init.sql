CREATE DATABASE IF NOT EXISTS safety_eval CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'safety_eval_user'@'%' IDENTIFIED BY 'change_this_password';
GRANT ALL PRIVILEGES ON safety_eval.* TO 'safety_eval_user'@'%';
FLUSH PRIVILEGES;
