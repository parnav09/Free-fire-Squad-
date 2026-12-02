import { createClient } from "npm:@supabase/supabase-js@2.117.1";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SubscriptionBody = {
  endpoint?: string;
  expirationTime?: number | null;
  keys?: { p256dh?: string; auth?: string };
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function constantTimeEquals(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function getSecretKey(): string {
  const dictionary = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dictionary) {
    const parsed = JSON.parse(dictionary);
    if (parsed.default) return parsed.default;
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!legacy) throw new Error("SUPABASE service key is not configured");
  return legacy;
}

function getPublishableKey(): string {
  const dictionary = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (dictionary) {
    const parsed = JSON.parse(dictionary);
    if (parsed.default) return parsed.default;
  }
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (!legacy) throw new Error("Supabase publishable key is not configured");
  return legacy;
}

function userClient(token: string) {
  return createClient(Deno.env.get("SUPABASE_URL")!, getPublishableKey(), {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function adminClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function handleSubscriptionAction(req: Request, body: Record<string, unknown>) {
  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "authentication_required" });

  const client = userClient(token);
  const { data: authData, error: authError } = await client.auth.getUser(token);
  if (authError || !authData.user) return json(401, { error: "invalid_session" });

  const teamId = typeof body.team_id === "string" ? body.team_id : "";
  const action = body.action;
  if (!teamId) return json(400, { error: "team_id_required" });

  if (action === "subscribe") {
    const subscription = body.subscription as SubscriptionBody | undefined;
    const endpoint = subscription?.endpoint ?? "";
    const p256dh = subscription?.keys?.p256dh ?? "";
    const authKey = subscription?.keys?.auth ?? "";
    if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
      return json(400, { error: "invalid_subscription" });
    }
    const expiration = subscription?.expirationTime
      ? new Date(subscription.expirationTime).toISOString()
      : null;
    const { error } = await client.rpc("peer_evolution_register_push_subscription", {
      p_team_id: teamId,
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth_key: authKey,
      p_expiration_time: expiration,
    });
    if (error) return json(403, { error: error.message });
    return json(200, { ok: true, subscribed: true });
  }

  if (action === "unsubscribe") {
    const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
    if (!endpoint.startsWith("https://")) return json(400, { error: "invalid_endpoint" });
    const { error } = await client.rpc("peer_evolution_unregister_push_subscription", {
      p_team_id: teamId,
      p_endpoint: endpoint,
    });
    if (error) return json(403, { error: error.message });
    return json(200, { ok: true, unsubscribed: true });
  }

  return json(400, { error: "unsupported_action" });
}

async function handleScheduledDelivery(req: Request) {
  const admin = adminClient();
  const { data: runtimeConfig, error: configError } = await admin.rpc("peer_evolution_get_push_runtime_config");
  if (configError || !runtimeConfig || typeof runtimeConfig !== "object") {
    return json(503, { error: "push_runtime_config_unavailable" });
  }

  const expected = typeof runtimeConfig.peer_evolution_push_cron_secret === "string"
    ? runtimeConfig.peer_evolution_push_cron_secret
    : "";
  const supplied = req.headers.get("x-peer-evolution-push-cron-secret") ?? "";
  if (!expected || !constantTimeEquals(expected, supplied)) {
    return json(401, { error: "invalid_scheduler_credential" });
  }

  const { data, error } = await admin.rpc("peer_evolution_claim_push_deliveries", { p_limit: 50 });
  if (error) return json(500, { error: "push_queue_claim_failed" });

  const deliveries = Array.isArray(data) ? data : [];
  const vapidPublic = typeof runtimeConfig.peer_evolution_vapid_public_key === "string"
    ? runtimeConfig.peer_evolution_vapid_public_key
    : "";
  const vapidPrivate = typeof runtimeConfig.peer_evolution_vapid_private_key === "string"
    ? runtimeConfig.peer_evolution_vapid_private_key
    : "";
  const vapidSubject = typeof runtimeConfig.peer_evolution_vapid_subject === "string"
    ? runtimeConfig.peer_evolution_vapid_subject
    : "";
  if (!vapidPublic || !vapidPrivate || !vapidSubject) {
    let recorded = 0;
    for (const delivery of deliveries) {
      const result = await admin.rpc("peer_evolution_record_push_result", {
        p_delivery_id: delivery.delivery_id,
        p_success: false,
        p_error: "vapid_configuration_missing",
        p_permanent_failure: false,
      });
      if (!result.error) recorded++;
    }
    return json(503, {
      error: "vapid_configuration_missing",
      claimed: deliveries.length,
      retried_or_fallback: recorded,
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  let sent = 0;
  let retriedOrFallback = 0;

  for (const delivery of deliveries) {
    const subscription = {
      endpoint: delivery.endpoint,
      keys: { p256dh: delivery.p256dh, auth: delivery.auth_key },
    };
    const payload = JSON.stringify({
      title: delivery.title,
      body: delivery.body,
      tag: delivery.tag,
      url: "/",
    });

    try {
      await webpush.sendNotification(subscription, payload, { TTL: 3600 });
      const result = await admin.rpc("peer_evolution_record_push_result", {
        p_delivery_id: delivery.delivery_id,
        p_success: true,
        p_error: null,
        p_permanent_failure: false,
      });
      if (result.error) throw new Error("push_result_write_failed");
      sent++;
    } catch (error) {
      const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
      const permanent = statusCode === 404 || statusCode === 410;
      const message = error instanceof Error ? error.message : "push_provider_error";
      const result = await admin.rpc("peer_evolution_record_push_result", {
        p_delivery_id: delivery.delivery_id,
        p_success: false,
        p_error: message.slice(0, 400),
        p_permanent_failure: permanent,
      });
      if (result.error) console.error("Unable to record push failure", result.error.message);
      retriedOrFallback++;
    }
  }

  return json(200, { ok: true, claimed: deliveries.length, sent, retried_or_fallback: retriedOrFallback });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    const length = Number(req.headers.get("content-length") ?? "0");
    if (length > 32768) return json(413, { error: "request_too_large" });
    const body = await req.json() as Record<string, unknown>;
    if (body.action === "scheduled_delivery") return await handleScheduledDelivery(req);
    return await handleSubscriptionAction(req, body);
  } catch (error) {
    console.error("peer-evolution-push request failed", error);
    return json(500, { error: "push_request_failed" });
  }
});
