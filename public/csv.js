(function () {
  function parseCSV(text) {
    if (typeof text !== "string") throw new Error("The CSV file could not be read.");
    const source = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;

    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (quoted) {
        if (character === '"') {
          if (source[index + 1] === '"') {
            value += '"';
            index += 1;
          } else {
            quoted = false;
          }
        } else {
          value += character;
        }
      } else if (character === '"' && value === "") {
        quoted = true;
      } else if (character === ",") {
        row.push(value);
        value = "";
      } else if (character === "\n" || character === "\r") {
        row.push(value);
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
        value = "";
        if (character === "\r" && source[index + 1] === "\n") index += 1;
      } else {
        value += character;
      }
    }

    if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
    row.push(value);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    if (!rows.length) throw new Error("The CSV file is empty.");

    const width = rows[0].length;
    if (width < 2 || rows.slice(1).some((entry) => entry.length !== width)) {
      throw new Error("The CSV rows do not all have the same number of columns.");
    }
    return rows;
  }

  function directionFromSignedAmount(amount, isCreditCard) {
    if (!Number.isFinite(amount) || amount === 0) return null;
    if (isCreditCard) return amount > 0 ? "Outcome" : "Income";
    return amount > 0 ? "Income" : "Outcome";
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseCSV, directionFromSignedAmount };
  } else {
    window.FinanceCsv = { parseCSV, directionFromSignedAmount };
  }
}());
