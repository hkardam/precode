ALTER TABLE "projects" ADD COLUMN "is_cadence_on" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "checks_plan_changes" boolean DEFAULT false NOT NULL;