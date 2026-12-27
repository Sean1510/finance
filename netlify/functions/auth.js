const {
  clearSessionCookie,
  createSessionCookie,
  getAuthConfig,
  passwordMatches,
} = require("./auth-utils");

function respond(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
    body: JSON.stringify(body),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return respond(400, { error: "Request body must be valid JSON." });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return respond(400, { error: "Request body must be a JSON object." });
  }

  try {
    const { password, secret } = getAuthConfig();
    const host = event.headers?.host || event.headers?.Host || "";

    if (body.action === "logout") {
      return respond(200, { authenticated: false }, { "Set-Cookie": clearSessionCookie(host) });
    }
    if (typeof body.password !== "string" || !passwordMatches(body.password, password)) {
      return respond(401, { error: "That password didn't match. Please try again." });
    }
    return respond(200, { authenticated: true }, {
      "Set-Cookie": createSessionCookie(secret, host),
    });
  } catch (error) {
    console.error("Authentication is not configured", error);
    return respond(500, {
      error: "The server must be configured with FINANCE_APP_PASSWORD and SESSION_SECRET.",
    });
  }
};
