export type Answer = { ok: boolean; status: number; data: Record<string, unknown> };

export async function post(url: string, body: object | FormData): Promise<Answer> {
  try {
    const form = body instanceof FormData;
    const res = await fetch(url, {
      method: "POST",
      headers: form ? undefined : { "Content-Type": "application/json" },
      body: form ? body : JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}
