CREATE TABLE "views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_shared" boolean NOT NULL,
	"config" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "tags" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "tags" SET DATA TYPE jsonb USING to_jsonb("tags");--> statement-breakpoint
-- Tags were only names until now. They start out grey.
UPDATE "projects" SET "tags" = (
	SELECT jsonb_agg(jsonb_build_object('name', "name", 'color', '#8b8d98') ORDER BY "position")
	FROM jsonb_array_elements_text("projects"."tags") WITH ORDINALITY AS "old"("name", "position")
) WHERE "tags" <> '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "tags" SET DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "views" ADD CONSTRAINT "views_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "views" ADD CONSTRAINT "views_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "views_project_id_index" ON "views" USING btree ("project_id");