
LOCAL DATABASE TABLES



CREATE TABLE `game1` (
	`game_id` INT(11) NOT NULL AUTO_INCREMENT,
	`current_row` INT(11) NULL DEFAULT NULL,
	`origin_code` TEXT NOT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`airport_code` TEXT NOT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`player_name` TEXT NULL DEFAULT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`seed` TEXT NOT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`status` TEXT NOT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`max_row` INT(11) NULL DEFAULT '0',
	`hops` INT(11) NULL DEFAULT '0',
	`seconds` DOUBLE NULL DEFAULT NULL,
	`battery` INT(11) NULL DEFAULT NULL,
	`score` INT(11) NULL DEFAULT NULL,
	`created_at` TEXT NULL DEFAULT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`finished_at` TEXT NULL DEFAULT NULL COLLATE 'utf8mb4_uca1400_ai_ci',
	`lanes` LONGTEXT NULL DEFAULT NULL COLLATE 'utf8mb4_bin',
	PRIMARY KEY (`game_id`) USING BTREE,
	CONSTRAINT `lanes` CHECK (json_valid(`lanes`))
)
COLLATE='utf8mb4_uca1400_ai_ci'
ENGINE=InnoDB
AUTO_INCREMENT=5
;
