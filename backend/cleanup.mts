import type { DB } from "./db.mts";
export async function cleanupExpired(db: DB) {
  await Promise.all([
    db`DELETE FROM support_messages WHERE id IN (SELECT id FROM support_messages WHERE created_at<=now()-interval '30 days' LIMIT 10000)`,
    db`DELETE FROM story_impressions WHERE day < (now() AT TIME ZONE 'Asia/Tehran')::date`,
    db`DELETE FROM daily_visits WHERE day < (now() AT TIME ZONE 'Asia/Tehran')::date-29`,
    db`DELETE FROM spam_totals WHERE day < (now() AT TIME ZONE 'Asia/Tehran')::date-29`,
    db`DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE created_at<now()-interval '30 days' LIMIT 10000)`,
    db`DELETE FROM submissions WHERE (owner_id,request_key) IN
      (SELECT owner_id,request_key FROM submissions WHERE expires_at<now() LIMIT 10000) AND expires_at<now()`,
    db`UPDATE account_state SET recovery_digest=null,recover_until=null
      WHERE owner_id IN (SELECT owner_id FROM account_state WHERE recover_until<now() LIMIT 10000) AND recover_until<now()`,
    db`DELETE FROM account_state WHERE owner_id IN
      (SELECT owner_id FROM account_state WHERE erased_at<now()-interval '91 days' LIMIT 10000)`,
    db`DELETE FROM rate_limits WHERE bucket IN
    (SELECT bucket FROM rate_limits WHERE expires_at<now() LIMIT 10000) AND expires_at<now()`,
  ]);
}
