CREATE TYPE "public"."agent_name" AS ENUM('plan_eval');--> statement-breakpoint
CREATE TYPE "public"."agent_run_status" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent" "agent_name" NOT NULL,
	"task_number" integer NOT NULL,
	"task_version" integer NOT NULL,
	"started_by_id" uuid NOT NULL,
	"status" "agent_run_status" DEFAULT 'running' NOT NULL,
	"step" text NOT NULL,
	"report" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"problem" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_task_number_tasks_number_fk" FOREIGN KEY ("task_number") REFERENCES "public"."tasks"("number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_started_by_id_users_id_fk" FOREIGN KEY ("started_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_task_number_agent_started_at_index" ON "agent_runs" USING btree ("task_number","agent","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_one_running" ON "agent_runs" USING btree ("task_number","agent") WHERE "agent_runs"."status" = 'running';