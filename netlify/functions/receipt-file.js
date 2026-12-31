const { neon } = require("@neondatabase/serverless");
const { connectLambda, getStore } = require("@netlify/blobs");
const { getAuthConfig, isAuthenticated } = require("./auth-utils");

function respond(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(body),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return respond(405, { error: "Method not allowed." });

  let secret;
  try {
    ({ secret } = getAuthConfig());
  } catch (error) {
    console.error("Receipt authentication is not configured", error);
    return respond(500, { error: "Receipt access is not configured." });
  }
  if (!isAuthenticated(event, secret)) {
    return respond(401, { error: "Please sign in to view this receipt." });
  }

  const receiptId = Number(event.queryStringParameters?.id);
  if (!Number.isSafeInteger(receiptId) || receiptId < 1) {
    return respond(400, { error: "Choose a valid receipt." });
  }
  if (!process.env.DATABASE_URL) {
    console.error("Receipt database is not configured");
    return respond(500, { error: "Receipt access is not configured." });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT "FILE KEY", "CONTENT TYPE"
      FROM "FINANCE"."RECEIPTS"
      WHERE id = ${receiptId}
    `;
    if (!rows[0]) return respond(404, { error: "Receipt not found." });

    connectLambda(event);
    const file = await getStore("finance-receipts").get(rows[0]["FILE KEY"], {
      type: "arrayBuffer",
    });
    if (!file) return respond(404, { error: "Receipt file not found in private storage." });
    return {
      statusCode: 200,
      headers: {
        "Content-Type": rows[0]["CONTENT TYPE"],
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
      isBase64Encoded: true,
      body: Buffer.from(file).toString("base64"),
    };
  } catch (error) {
    console.error("Could not load receipt file", error);
    return respond(500, { error: "The receipt file could not be loaded. Check database and Netlify Blobs configuration." });
  }
};
