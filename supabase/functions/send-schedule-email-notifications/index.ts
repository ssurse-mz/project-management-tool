import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Item = {
  id: string;
  item_id: string;
  task_deliverable: string;
  start_date: string | null;
  end_date: string | null;
  revised_start: string | null;
  revised_end: string | null;
  status: string | null;
  week: string | null;
  phase_sprint: string | null;
  internal_owner: string | null;
  tracker_id: string;
  schedule_trackers: { project_id: string; tracker_name: string; projects: { project_name: string } };
};

function localDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

function addDays(dateText: string, days: number) {
  const [year, month, day] = dateText.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char] || char));
}

function emailHtml(ownerName: string, projectName: string, type: string, items: Item[], periodLabel: string) {
  const rows = items.map((item) => {
    const start = item.revised_start || item.start_date || "—";
    const end = item.revised_end || item.end_date || "—";
    return `<tr>
      <td style="padding:9px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.item_id)}</td>
      <td style="padding:9px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.task_deliverable)}</td>
      <td style="padding:9px;border-bottom:1px solid #e5e7eb">${escapeHtml(start)}</td>
      <td style="padding:9px;border-bottom:1px solid #e5e7eb">${escapeHtml(end)}</td>
      <td style="padding:9px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.status || "Not Started")}</td>
    </tr>`;
  }).join("");
  const title = type === "NEXT_WEEK_DIGEST" ? "Upcoming tasks for next week" : "Tasks approaching their due date";
  return `<div style="font-family:Arial,sans-serif;color:#1f2937;max-width:850px;margin:auto">
    <h2>${title}</h2>
    <p>Hello ${escapeHtml(ownerName)},</p>
    <p>Here is your schedule reminder for <strong>${escapeHtml(projectName)}</strong> (${escapeHtml(periodLabel)}).</p>
    <table style="border-collapse:collapse;width:100%;font-size:13px">
      <thead><tr style="background:#f3f4f6;text-align:left">
        <th style="padding:9px">Item ID</th><th style="padding:9px">Task / Deliverable</th>
        <th style="padding:9px">Start Date</th><th style="padding:9px">End Date</th><th style="padding:9px">Status</th>
      </tr></thead><tbody>${rows}</tbody>
    </table>
    <p>Please review your assigned items and update their status in the Project Management Tool.</p>
    <p>Regards,<br/>Project Management Tool</p>
  </div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const expectedSecret = Deno.env.get("NOTIFICATION_CRON_SECRET");
  const suppliedSecret = req.headers.get("x-notification-secret");
  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("EMAIL_FROM");
  if (!resendApiKey || !fromEmail) {
    return new Response(JSON.stringify({ error: "Missing RESEND_API_KEY or EMAIL_FROM secret" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const { data: settings, error: settingsError } = await supabase.from("email_notification_settings").select("*").eq("is_enabled", true);
  if (settingsError) return new Response(JSON.stringify({ error: settingsError.message }), { status: 500 });
  const now = new Date();
  const today = localDate(now, "Asia/Kolkata");
  const dayOfWeek = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(now);
  const results: Record<string, number> = { sent: 0, failed: 0, skipped: 0 };
  const skipReasons: Record<string, number> = { missing_email: 0, existing_log: 0, log_insert_error: 0 };

  const { data: rawItems, error: itemsError } = await supabase.from("schedule_items")
    .select("id,item_id,task_deliverable,start_date,end_date,revised_start,revised_end,status,week,phase_sprint,internal_owner,tracker_id,schedule_trackers(project_id,tracker_name,projects(project_name))")
    .not("internal_owner", "is", null);
  if (itemsError) return new Response(JSON.stringify({ error: itemsError.message }), { status: 500 });

  const { data: ownerRows, error: ownerError } = await supabase.from("project_owners")
    .select("id,project_id,owner_name,owner_type,email_address,is_active")
    .eq("owner_type", "INTERNAL").eq("is_active", true);
  if (ownerError) return new Response(JSON.stringify({ error: ownerError.message }), { status: 500 });

  const owners = ownerRows || [];
  const items = (rawItems || []) as unknown as Item[];
  const eligible = items.filter(item => !["COMPLETED", "CANCELLED"].includes((item.status || "").toUpperCase()));
  const nextMonday = addDays(today, dayOfWeek === "Fri" ? 3 : dayOfWeek === "Sat" ? 2 : dayOfWeek === "Sun" ? 1 : (8 - ((new Date(today + "T00:00:00Z").getUTCDay() || 7))) % 7);
  const nextSunday = addDays(nextMonday, 6);

  async function send(owner: typeof owners[number], type: "NEXT_WEEK_DIGEST" | "DUE_DATE_REMINDER", group: Item[], periodKey: string, projectId: string, projectName: string, scheduleItemId: string | null = null) {
    if (!owner.email_address?.trim()) { results.skipped++; skipReasons.missing_email++; return; }
    let existingQuery = supabase.from("email_notification_log").select("id,notification_status")
      .eq("recipient_email", owner.email_address.trim()).eq("notification_type", type).eq("period_key", periodKey);
    existingQuery = scheduleItemId ? existingQuery.eq("schedule_item_id", scheduleItemId) : existingQuery.is("schedule_item_id", null);
    const existing = await existingQuery.limit(1);
    if (existing.error) { results.failed++; return; }
    if (existing.data?.length) {
      const priorStatus = existing.data[0].notification_status;
      if (priorStatus === "FAILED") {
        await supabase.from("email_notification_log").delete().eq("id", existing.data[0].id);
      } else {
        results.skipped++;
        skipReasons.existing_log++;
        return;
      }
    }
    const inserted = await supabase.from("email_notification_log").insert({
      project_id: projectId, owner_id: owner.id, recipient_email: owner.email_address.trim(),
      notification_type: type, period_key: periodKey, schedule_item_id: scheduleItemId, notification_status: "PENDING",
    }).select("id").single();
    if (inserted.error) { results.failed++; skipReasons.log_insert_error++; return; }

    const subject = type === "NEXT_WEEK_DIGEST"
      ? `Next week's schedule – ${projectName} – ${periodKey}`
      : `Action required: tasks due soon – ${projectName}`;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail, to: [owner.email_address.trim()], subject,
          html: emailHtml(owner.owner_name, projectName, type, group, periodKey),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || JSON.stringify(body));
      await supabase.from("email_notification_log").update({ notification_status: "SENT", provider_message_id: body.id, sent_at: new Date().toISOString() }).eq("id", inserted.data.id);
      results.sent++;
    } catch (error) {
      await supabase.from("email_notification_log").update({ notification_status: "FAILED", error_message: String(error) }).eq("id", inserted.data.id);
      results.failed++;
    }
  }

  const weeklyEnabled = settings?.some(s => s.setting_key === "NEXT_WEEK_DIGEST");
  const dueEnabled = settings?.some(s => s.setting_key === "DUE_DATE_REMINDER");
  const byOwnerProject = new Map<string, { owner: typeof owners[number]; projectId: string; projectName: string; tasks: Item[] }>();
  for (const item of eligible) {
    const projectId = item.schedule_trackers?.project_id;
    const projectName = item.schedule_trackers?.projects?.project_name || "Project";
    if (!projectId) continue;
    const owner = owners.find(o => o.project_id === projectId && o.owner_name === item.internal_owner);
    if (!owner) continue;
    const key = owner.id + ":" + projectId;
    if (!byOwnerProject.has(key)) byOwnerProject.set(key, { owner, projectId, projectName, tasks: [] });
    byOwnerProject.get(key)!.tasks.push(item);
  }

  for (const group of byOwnerProject.values()) {
    if (weeklyEnabled && dayOfWeek === "Fri") {
      const tasks = group.tasks.filter(item => {
        const start = item.revised_start || item.start_date;
        const end = item.revised_end || item.end_date;
        return start && end && start <= nextSunday && end >= nextMonday;
      });
      if (tasks.length) await send(group.owner, "NEXT_WEEK_DIGEST", tasks, nextMonday, group.projectId, group.projectName);
    }
    if (dueEnabled) {
      const dueTasks = group.tasks.filter(item => (item.revised_end || item.end_date) === addDays(today, 2));
      for (const item of dueTasks) {
        await send(group.owner, "DUE_DATE_REMINDER", [item], today + ":" + addDays(today, 2), group.projectId, group.projectName, item.id);
      }
    }
  }

  return new Response(JSON.stringify({ date: today, dayOfWeek, nextMonday, nextSunday, ...results, skipReasons }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
