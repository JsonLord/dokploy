ALTER TABLE "application" ADD COLUMN "hfToken" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "hfSpaceName" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "hfSpaceOwner" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "hfDeploymentEnabled" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "selfHealingEnabled" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "julesApiKey" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "maxSelfHealingRetries" integer DEFAULT 3;