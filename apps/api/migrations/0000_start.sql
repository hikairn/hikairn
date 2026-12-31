CREATE TABLE `friends` (
	`low` integer NOT NULL,
	`high` integer NOT NULL,
	`asker` integer NOT NULL,
	`accepted` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`low`, `high`),
	FOREIGN KEY (`low`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`high`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `other_friend` ON `friends` (`high`);--> statement-breakpoint
CREATE TABLE `hikes` (
	`owner` integer NOT NULL,
	`id` text NOT NULL,
	`version` integer NOT NULL,
	`changed` integer NOT NULL,
	`removed` integer DEFAULT false NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`made` integer DEFAULT 0 NOT NULL,
	`outing` integer DEFAULT false NOT NULL,
	`shared` integer DEFAULT false NOT NULL,
	`distance` real DEFAULT 0 NOT NULL,
	`ascent` real DEFAULT 0 NOT NULL,
	`descent` real DEFAULT 0 NOT NULL,
	`hours` real,
	`grade` integer,
	`estimated` integer DEFAULT false NOT NULL,
	`stops` text,
	PRIMARY KEY(`owner`, `id`),
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `news` ON `hikes` (`owner`,`version`);--> statement-breakpoint
CREATE TABLE `likes` (
	`owner` integer NOT NULL,
	`hike` text NOT NULL,
	`liker` integer NOT NULL,
	PRIMARY KEY(`owner`, `hike`, `liker`),
	FOREIGN KEY (`liker`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `likes_of` ON `likes` (`liker`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`clerk` text NOT NULL,
	`heart` integer,
	`preferences` text,
	`tuned` integer DEFAULT 0 NOT NULL,
	`handle` text NOT NULL,
	`picture` text DEFAULT '' NOT NULL,
	`open` integer DEFAULT false NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_clerk_unique` ON `users` (`clerk`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_handle_unique` ON `users` (`handle`);