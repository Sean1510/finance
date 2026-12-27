const assert = require("node:assert/strict");
const { test } = require("node:test");
const { handler } = require("../netlify/functions/auth");

process.env.FINANCE_APP_PASSWORD = "test-password-long";
process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-characters";

test("sign-in rejects an incorrect password", async () => {
  const response = await handler({
    httpMethod: "POST",
    headers: { host: "finance.example.netlify.app" },
    body: JSON.stringify({ password: "incorrect-password" }),
  });

  assert.equal(response.statusCode, 401);
  assert.equal(response.headers["Set-Cookie"], undefined);
});

test("sign-in sets a secure, HTTP-only, time-limited session cookie", async () => {
  const response = await handler({
    httpMethod: "POST",
    headers: { host: "finance.example.netlify.app" },
    body: JSON.stringify({ password: process.env.FINANCE_APP_PASSWORD }),
  });

  assert.equal(response.statusCode, 200);
  const cookie = response.headers["Set-Cookie"];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=43200/);
});

test("sign-out expires the session cookie", async () => {
  const response = await handler({
    httpMethod: "POST",
    headers: { host: "finance.example.netlify.app" },
    body: JSON.stringify({ action: "logout" }),
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.headers["Set-Cookie"], /Max-Age=0/);
});
