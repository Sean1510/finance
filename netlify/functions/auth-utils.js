const { createHmac, timingSafeEqual } = require("node:crypto");

const COOKIE_NAME = "finance_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;

function getAuthConfig() {
  const password = process.env.FINANCE_APP_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!password || password.length < 12 || !secret || Buffer.byteLength(secret) < 32) {
    throw new Error("FINANCE_APP_PASSWORD and a 32-character SESSION_SECRET are required");
  }
  return { password, secret };
}

function signature(expiry, secret) {
  return createHmac("sha256", secret).update(expiry).digest("base64url");
}

function cookieValue(event) {
  const cookies = event.headers?.cookie || event.headers?.Cookie || "";
  const item = cookies.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return item ? item.slice(COOKIE_NAME.length + 1) : "";
}

function isLocalHost(host) {
  const normalized = host.toLowerCase();
  return normalized.startsWith("[::1]") ||
    normalized === "localhost" ||
    normalized.startsWith("localhost:") ||
    normalized === "127.0.0.1" ||
    normalized.startsWith("127.0.0.1:");
}

function isAuthenticated(event, secret) {
  const [expiry, suppliedSignature, ...extra] = cookieValue(event).split(".");
  if (!expiry || !suppliedSignature || extra.length || !/^\d+$/.test(expiry)) return false;
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(signature(expiry, secret));
  const supplied = Buffer.from(suppliedSignature);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function createSessionCookie(secret, host = "") {
  const expiry = String(Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS);
  const token = `${expiry}.${signature(expiry, secret)}`;
  const secure = isLocalHost(host) ? "" : "; Secure";
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

function clearSessionCookie(host = "") {
  const secure = isLocalHost(host) ? "" : "; Secure";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

function passwordMatches(input, expected) {
  const suppliedHash = createHmac("sha256", "finance-login").update(input).digest();
  const expectedHash = createHmac("sha256", "finance-login").update(expected).digest();
  return timingSafeEqual(suppliedHash, expectedHash);
}

module.exports = {
  clearSessionCookie,
  createSessionCookie,
  getAuthConfig,
  isAuthenticated,
  passwordMatches,
};
