(function (Velora) {
  let csrfToken = "";

  function classifyRoute(path = "") {
    const route = String(path).split("?")[0].replace(/^\/api\/v1\/?/, "");
    if (route === "client-errors" || route.startsWith("client-errors/")) return null;
    if (route === "frontend") return { category: "frontend", route: "frontend" };
    if (route.startsWith("conversations")) return { category: "chat", route: "conversations" };
    if (route.startsWith("characters")) return { category: "image", route: "characters" };
    if (route.startsWith("profile")) return { category: "image", route: "profile" };
    if (route.startsWith("worlds/generate")) return { category: "generation", route: "worlds_generate" };
    if (route.startsWith("worlds")) return { category: "image", route: "worlds" };
    return { category: "api", route: "other" };
  }

  function reportClientError(path, code, requestId = "") {
    const classification = classifyRoute(path);
    if (!classification) return;
    const payload = {
      ...classification,
      code,
      request_id: /^[A-Za-z0-9._-]{1,64}$/.test(requestId) ? requestId : "",
    };
    fetch("/api/v1/client-errors/", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  }

  async function readResponse(response, path = "", method = "GET") {
    if (response.status === 204) return null;
    const responseText = await response.text();
    let body = {};
    try { body = responseText ? JSON.parse(responseText) : {}; } catch {}
    if (!response.ok) {
      const errorPath = response.url ? new URL(response.url).pathname : "";
      if (response.status >= 500) {
        const classification = classifyRoute(errorPath);
        const code = classification?.category === "image" && !["GET", "HEAD"].includes(method) ? "image_upload_failed"
          : classification?.category === "generation" ? "generation_failed" : "server_error";
        reportClientError(path || errorPath, code, response.headers.get("X-Request-ID") || "");
      }
      const detail = body.detail || Object.values(body).flat().find(value => typeof value === "string");
      const error = new Error(detail || `Ошибка запроса (${response.status}).`);
      error.status = response.status;
      error.requestId = response.headers.get("X-Request-ID") || "";
      error.csrfFailure = response.status === 403 && /csrf/i.test(`${detail || ""} ${responseText}`);
      throw error;
    }
    return body;
  }

  async function getCsrfToken() {
    const response = await fetch("/api/v1/csrf/", { credentials: "same-origin" });
    const body = await readResponse(response);
    csrfToken = body.csrfToken;
    return csrfToken;
  }

  async function request(path, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const headers = new Headers(options.headers || {});
    const isForm = options.body instanceof FormData;
    if (options.body && !isForm && typeof options.body !== "string") {
      headers.set("Content-Type", "application/json");
      options = { ...options, body: JSON.stringify(options.body) };
    }
    if (! ["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
      headers.set("X-CSRFToken", csrfToken || await getCsrfToken());
    }
    let response;
    try {
      response = await fetch(`/api/v1${path}`, { ...options, method, headers, credentials: "same-origin" });
    } catch (error) {
      const classification = classifyRoute(path);
      const code = classification?.category === "image" ? "image_upload_failed"
        : classification?.category === "generation" ? "generation_failed" : "network_error";
      reportClientError(path, code);
      throw error;
    }
    try {
      const result = await readResponse(response, path, method);
      if (response.ok && /^\/auth\/(?:login|register|logout)\/?$/.test(path)) await getCsrfToken();
      return result;
    } catch (error) {
      if (!error.csrfFailure) throw error;

      headers.set("X-CSRFToken", await getCsrfToken());
      response = await fetch(`/api/v1${path}`, { ...options, method, headers, credentials: "same-origin" });
      return readResponse(response, path, method);
    }
  }

  window.addEventListener("error", () => reportClientError("frontend", "uncaught_error"));
  window.addEventListener("unhandledrejection", () => reportClientError("frontend", "unhandled_rejection"));

  Velora.api = {
    request,
    get: path => request(path),
    post: (path, body) => request(path, { method: "POST", body }),
    patch: (path, body) => request(path, { method: "PATCH", body }),
    put: (path, body) => request(path, { method: "PUT", body }),
    delete: path => request(path, { method: "DELETE" }),
  };
})(window.Velora = window.Velora || {});
