CREATE TABLE "auth_code_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"destination_hash" text NOT NULL,
	"channel" text NOT NULL,
	"purpose" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "phone_number" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "phone_number_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "auth_code_log_destination_sent_idx" ON "auth_code_log" USING btree ("destination_hash","sent_at");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_phone_number_unique" UNIQUE("phone_number");