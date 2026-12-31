const RECEIPT_API_URL = "/.netlify/functions/receipts";
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;

const form = document.querySelector("#phone-receipt-form");
const fileInput = document.querySelector("#phone-receipt-file");
const errorElement = document.querySelector("#phone-upload-error");
const statusElement = document.querySelector("#phone-upload-status");
const submitButton = document.querySelector("#phone-upload-submit");
const uploadToken = window.location.hash.slice(1);
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`The upload service returned an unreadable response (HTTP ${response.status}).`);
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = String(reader.result || "");
      resolve(result.slice(result.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(new Error("The selected receipt file could not be read.")));
    reader.readAsDataURL(file);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorElement.hidden = true;
  statusElement.textContent = "";
  const file = fileInput.files[0];
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(uploadToken)) {
    errorElement.textContent = "This upload link is invalid. Create a new QR code in the finance dashboard.";
    errorElement.hidden = false;
    return;
  }
  if (!file || !allowedTypes.has(file.type) || file.size > MAX_RECEIPT_BYTES) {
    errorElement.textContent = "Choose a JPEG, PNG, WebP, or PDF receipt no larger than 4 MB.";
    errorElement.hidden = false;
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Uploading receipt…";
  try {
    const response = await fetch(RECEIPT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "uploadReceipt",
        token: uploadToken,
        fileName: file.name,
        contentType: file.type,
        fileBase64: await fileToBase64(file),
      }),
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result.error || "The receipt could not be uploaded.");
    form.reset();
    statusElement.textContent = "Receipt uploaded. You can close this page and return to your dashboard.";
  } catch (error) {
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Upload receipt <span aria-hidden="true">→</span>';
  }
});
