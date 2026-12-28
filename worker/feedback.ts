interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  ALLOWED_ORIGIN: string;
  GITHUB_TOKEN: string;
  FEEDBACK_LIMIT: RateLimiter;
  ISSUE_LIMIT: RateLimiter;
}

const issues = "https://api.github.com/repos/firebolt007/WhoSaysWhat/issues";
const categories = new Set(["使用问题", "功能建议", "内容纠错", "其他"]);
const maxBytes = 16 * 1024;

// Bound the input even when the browser sends a chunked request.
async function readFeedback(request: Request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    json += decoder.decode(value, { stream: true });
  }
  const { category, title, body } = JSON.parse(json + decoder.decode()) ?? {};
  if (
    !categories.has(category) ||
    typeof title !== "string" || !title.trim() || title.length > 100 ||
    typeof body !== "string" || !body.trim() || body.length > 2000
  ) return null;

  // Feedback appears under the service account. Keep user text literal in
  // GitHub Markdown, including mentions, images and issue-closing keywords.
  const heading = title.trim().replace(/\s+/g, " ").replaceAll("@", "＠");
  const message = body.trim().replace(/\r\n?/g, "\n").replace(/^/gm, "    ");
  return { title: `【${category}】${heading}`, body: `来自 WhoSaysWhat 网站的用户反馈\n\n${message}` };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/feedback") return new Response(null, { status: 404 });
    const origin = request.headers.get("Origin");
    if (!origin || origin !== env.ALLOWED_ORIGIN) return new Response(null, { status: 403 });
    const headers = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const reply = (status: number) => new Response(null, { status, headers });
    if (request.method === "OPTIONS") return reply(204);
    if (request.method !== "POST") return reply(405);
    const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return reply(415);
    if (!env.GITHUB_TOKEN) return reply(503);

    try {
      const key = request.headers.get("CF-Connecting-IP") ?? "local";
      if (!(await env.FEEDBACK_LIMIT.limit({ key })).success) return reply(429);
      const feedback = await readFeedback(request).catch(() => null);
      if (!feedback) return reply(400);
      if (!(await env.ISSUE_LIMIT.limit({ key: "all" })).success) return reply(429);

      const result = await fetch(issues, {
        method: "POST",
        redirect: "error",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          "Content-Type": "application/json",
          "User-Agent": "WhoSaysWhat-feedback",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify(feedback),
        signal: AbortSignal.timeout(10000),
      });
      if (result.status === 429) return reply(429);
      if (result.status !== 201) return reply(502);
      const { number } = await result.json() as { number: number };
      if (!Number.isSafeInteger(number) || number < 1) return reply(502);
      return Response.json({ number }, { status: 201, headers });
    } catch {
      return reply(502);
    }
  },
};
