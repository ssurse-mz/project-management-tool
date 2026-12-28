import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-notification-secret",
};

type Owner = { id: string; project_id: string; owner_name: string; email_address: string | null; slack_username: string | null };
type Item = {
  id: string; item_id: string; task_deliverable: string; start_date: string | null;
  end_date: string | null; revised_start: string | null; revised_end: string | null;
  status: string | null; internal_owner: string | null;
  schedule_trackers: { project_id: string; projects: { project_name: string } };
};

function dateInZone(date: Date, zone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function addDays(value: string, amount: number) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + amount)).toISOString().slice(0, 10);
}
function escapeText(value: string) {
  return value.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  const expected = Deno.env.get("NOTIFICATION_CRON_SECRET");
  if (!expected || req.headers.get("x-notification-secret") !== expected) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const token = Deno.env.get("SLACK_BOT_TOKEN");
  if (!token) return new Response(JSON.stringify({ error: "Missing SLACK_BOT_TOKEN secret" }), { status: 500, headers: corsHeaders });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settings, error: settingsError } = await supabase.from("slack_notification_settings").select("*").eq("is_enabled", true);
  if (settingsError) return new Response(JSON.stringify({ error: settingsError.message }), { status: 500, headers: corsHeaders });

  const { data: rawItems, error: itemError } = await supabase.from("schedule_items")
    .select("id,item_id,task_deliverable,start_date,end_date,revised_start,revised_end,status,internal_owner,schedule_trackers(project_id,projects(project_name))")
    .not("internal_owner", "is", null);
  if (itemError) return new Response(JSON.stringify({ error: itemError.message }), { status: 500, headers: corsHeaders });

  const { data: ownerRows, error: ownerError } = await supabase.from("project_owners")
    .select("id,project_id,owner_name,email_address,slack_username")
    .eq("owner_type", "INTERNAL").eq("is_active", true);
  if (ownerError) return new Response(JSON.stringify({ error: ownerError.message }), { status: 500, headers: corsHeaders });

  const zone = "Asia/Kolkata";
  const today = dateInZone(new Date(), zone);
  const enabled = new Set((settings || []).map((s: { setting_key: string }) => s.setting_key));
  const items = (rawItems || []) as unknown as Item[];
  const owners = (ownerRows || []) as Owner[];
  const result = { date: today, sent: 0, failed: 0, skipped: 0, examined: 0 };

  async function slackApi(method: string, body: Record<string, unknown>) {
    const isLookup = method === "users.lookupByEmail";
    const url = new URL("https://slack.com/api/" + method);
    const headers: Record<string, string> = { Authorization: "Bearer " + token };
    const request: RequestInit = { method: isLookup ? "GET" : "POST", headers };
    if (isLookup) {
      for (const [key, value] of Object.entries(body)) url.searchParams.set(key, String(value));
    } else {
      headers["Content-Type"] = "application/json; charset=utf-8";
      request.body = JSON.stringify(body);
    }
    const response = await fetch(url.toString(), request);
    const json = await response.json();
    if (!response.ok || !json.ok) throw new Error(method + ": " + (json.error || "Slack API request failed"));
    return json;
  }

  for (const item of items) {
    const status = (item.status || "").toUpperCase();
    if (status === "COMPLETED" || status === "CANCELLED") continue;
    const projectId = item.schedule_trackers?.project_id;
    if (!projectId) continue;
    const owner = owners.find((o) => o.project_id === projectId && o.owner_name === item.internal_owner);
    if (!owner) continue;
    const endDate = item.revised_end || item.end_date;
    if (!endDate) continue;

    const type = endDate === addDays(today, 2) && enabled.has("DUE_DATE_2_DAYS")
      ? "DUE_DATE_2_DAYS"
      : endDate === today && enabled.has("DUE_DATE_TODAY") ? "DUE_DATE_TODAY" : null;
    if (!type) continue;
    result.examined++;

    const existing = await supabase.from("slack_notification_log").select("id,notification_status")
      .eq("schedule_item_id", item.id).eq("notification_type", type).eq("period_key", endDate).limit(1).maybeSingle();

    let logId: string;
    if (existing.data) {
      if (existing.data.notification_status === "SENT" || existing.data.notification_status === "PENDING") {
        result.skipped++;
        continue;
      }
      const retry = await supabase.from("slack_notification_log").update({
        owner_id: owner.id, notification_status: "PENDING", error_message: null,
        recipient_slack_user_id: null, slack_message_ts: null, sent_at: null,
      }).eq("id", existing.data.id).select("id").single();
      if (retry.error || !retry.data) { result.skipped++; continue; }
      logId = retry.data.id;
    } else {
      const created = await supabase.from("slack_notification_log").insert({
        project_id: projectId, owner_id: owner.id, schedule_item_id: item.id,
        notification_type: type, period_key: endDate, notification_status: "PENDING",
      }).select("id").single();
      if (created.error || !created.data) { result.skipped++; continue; }
      logId = created.data.id;
    }

    try {
      if (!owner.email_address) throw new Error("Internal Owner email address is missing");
      const lookup = await slackApi("users.lookupByEmail", { email: owner.email_address.trim() });
      const slackUserId = lookup.user?.id as string | undefined;
      if (!slackUserId) throw new Error("Slack user was not found for the Internal Owner email");
      const projectName = item.schedule_trackers?.projects?.project_name || "Project";
      const lead = type === "DUE_DATE_2_DAYS" ? "Due in 2 days" : "Due today";
      const message = [
        `*Schedule reminder: ${lead}*`,
        `*Project:* ${escapeText(projectName)}`,
        `*Item ID:* ${escapeText(item.item_id)}`,
        `*Task:* ${escapeText(item.task_deliverable || "Untitled task")}`,
        `*End date:* ${endDate}`,
        `*Status:* ${escapeText(item.status || "Not Started")}`,
        "Please review this item in the Project Management Tool."
      ].join("\n");
      const conversation = await slackApi("conversations.open", { users: slackUserId });
      const dmChannelId = conversation.channel?.id as string | undefined;
      if (!dmChannelId) throw new Error("conversations.open: Slack did not return a DM channel ID");
      const posted = await slackApi("chat.postMessage", { channel: dmChannelId, text: message });
      await supabase.from("slack_notification_log").update({
        recipient_slack_user_id: slackUserId, slack_message_ts: posted.ts,
        notification_status: "SENT", sent_at: new Date().toISOString()
      }).eq("id", logId);
      result.sent++;
    } catch (error) {
      await supabase.from("slack_notification_log").update({
        notification_status: "FAILED", error_message: String(error)
      }).eq("id", logId);
      result.failed++;
    }
  }

  return new Response(JSON.stringify(result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
