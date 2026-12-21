export async function readJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status}).`);
    }
    return {} as T;
  }

  if (trimmed.startsWith("<")) {
    throw new Error(
      res.status >= 500
        ? "Server returned an unexpected HTML error page. Please try again."
        : "API endpoint returned HTML instead of JSON. Refresh the page or restart the studio server."
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(
      res.ok
        ? "Received malformed JSON from studio server."
        : `Request failed (${res.status}).`
    );
  }
}
