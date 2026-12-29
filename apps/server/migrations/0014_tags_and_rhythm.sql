CREATE TYPE "public"."rhythm" AS ENUM('free', 'plan', 'review');--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "rhythm" "rhythm" DEFAULT 'review' NOT NULL;--> statement-breakpoint
-- Labels were free text until now. Those in use become the project's first tags.
UPDATE "projects" SET "tags" = "used"."names" FROM (
	SELECT "project_id", array_agg(DISTINCT "label" ORDER BY "label") AS "names"
	FROM "tasks", unnest("labels") AS "label" GROUP BY "project_id"
) AS "used" WHERE "used"."project_id" = "projects"."id";
