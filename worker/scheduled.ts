import { cleanupChallengeUploads } from "./challengeCleanup";
import { FACEBOOK_PUBLISHING_CRON, invokeFacebookPublisher, type FacebookEnv } from "./facebookPublishing";
import { manilaDate } from "../src/sanity/queries";

export interface ScheduledEvent { cron: string; scheduledTime: number }
interface ScheduledEnv extends FacebookEnv { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string }

export function handleScheduled(event: ScheduledEvent, env: ScheduledEnv, context: { waitUntil(promise: Promise<unknown>): void }) {
  if (event.cron === "17 * * * *") {
    context.waitUntil(cleanupChallengeUploads(env).then(removed => {
      console.info(JSON.stringify({ event: "challenge_upload_cleanup", removed }));
    }));
  }
  if (event.cron === FACEBOOK_PUBLISHING_CRON) {
    if (env.FACEBOOK_PUBLISHING_ENABLED !== "true") {
      console.info(JSON.stringify({ event: "devotional_facebook", status: "disabled" }));
      return;
    }
    context.waitUntil(invokeFacebookPublisher(env, { action: "automatic", expectedDate: manilaDate(new Date(event.scheduledTime)) }).then(async response => {
      const result = await response.json() as { status: string };
      if (!response.ok || ["configuration_error", "cms_error", "preview_unavailable", "storage_error", "needs_review"].includes(result.status)) {
        // Mark the cron execution as failed, without exposing upstream errors/tokens.
        throw new Error(`Devotional publishing: ${result.status}`);
      }
    }));
  }
}
