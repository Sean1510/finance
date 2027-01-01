(function (root, factory) {
  const matching = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = matching;
  } else {
    root.FinanceReceiptMatching = matching;
  }
})(globalThis, function () {
  function merchantTokens(value) {
    const ignored = new Set([
      "canada", "canadian", "inc", "ltd", "limited", "corp", "corporation",
      "store", "location", "online", "purchase", "debit", "credit", "visa",
      "mastercard", "mc", "ca", "on", "ontario",
    ]);
    return new Set(String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1 && !ignored.has(token)));
  }

  function receiptMerchantCoverage(merchant, description) {
    const merchantWords = merchantTokens(merchant);
    if (!merchantWords.size) return 0;
    const descriptionWords = merchantTokens(description);
    let matches = 0;
    for (const word of merchantWords) {
      if (descriptionWords.has(word)) matches += 1;
    }
    return matches / merchantWords.size;
  }

  function transactionCardSuffixMatches(transaction) {
    const maskedDigits = String(transaction.DESCRIPTION || "")
      .match(/\b(\d{4})\*{3,}(\d{4})\b/);
    const accountDigits = String(transaction.account_number || "").replace(/\D/g, "");
    return Boolean(maskedDigits && accountDigits.length >= 8 &&
      accountDigits.startsWith(maskedDigits[1]) &&
      accountDigits.endsWith(maskedDigits[2]));
  }

  function receiptMatchCandidate(transaction, receipt) {
    const receiptDateText = String(receipt["RECEIPT DATE"] || "").slice(0, 10);
    const transactionDateText = String(transaction["TRANSACTION DATE"] || "").slice(0, 10);
    const receiptDateValue = receiptDateText
      ? new Date(`${receiptDateText}T00:00:00.000Z`).getTime()
      : null;
    const transactionDateValue = transactionDateText
      ? new Date(`${transactionDateText}T00:00:00.000Z`).getTime()
      : null;
    const receiptDate = Number.isFinite(receiptDateValue) ? receiptDateValue : null;
    const transactionDate = Number.isFinite(transactionDateValue)
      ? transactionDateValue
      : null;
    const dayDifference = receiptDate !== null && transactionDate !== null
      ? Math.abs(transactionDate - receiptDate) / (24 * 60 * 60 * 1000)
      : null;
    const receiptTotal = Number(receipt.TOTAL);
    const hasTotal = receipt.TOTAL !== null && receipt.TOTAL !== undefined &&
      receipt.TOTAL !== "" && Number.isFinite(receiptTotal);
    const transactionAmount = Number(transaction.AMOUNT);
    const amountDifference = hasTotal && Number.isFinite(transactionAmount)
      ? Math.abs(Math.round(transactionAmount * 100) -
        Math.round(receiptTotal * 100)) / 100
      : null;
    const merchantCoverage = receiptMerchantCoverage(
      receipt.MERCHANT,
      transaction.DESCRIPTION,
    );
    const cardSuffixMatches = transactionCardSuffixMatches(transaction);
    let score = 0;
    const reasons = [];
    if (amountDifference !== null) {
      if (amountDifference === 0) {
        score += 50;
        reasons.push("exact amount");
      } else if (amountDifference <= 0.05) {
        score += 40;
        reasons.push("amount within $0.05");
      } else if (amountDifference <= 1) {
        score += 28;
        reasons.push("amount within $1");
      } else if (amountDifference <= 5) {
        score += 15;
        reasons.push("amount within $5");
      }
    }
    if (merchantCoverage > 0) {
      score += Math.round(30 * merchantCoverage);
      reasons.push(merchantCoverage === 1 ? "merchant matches" : "merchant partly matches");
    }
    if (cardSuffixMatches) {
      score += 10;
      reasons.push("card digits match");
    }
    if (dayDifference !== null) {
      if (dayDifference <= 3) {
        score += 15;
        reasons.push("date within 3 days");
      } else if (dayDifference <= 14) {
        score += 10;
        reasons.push("date within 14 days");
      } else if (dayDifference <= 45) {
        score += 3;
        reasons.push("date within 45 days");
      }
    }
    return {
      receipt,
      score,
      dayDifference,
      amountDifference,
      merchantCoverage,
      cardSuffixMatches,
      reasons,
      searchText: [
        receipt.MERCHANT,
        receipt["FILE NAME"],
        receipt["RECEIPT DATE"],
        receipt.TOTAL,
        receipt.STATUS,
      ].join(" ").toLowerCase(),
    };
  }

  function matchingTransactions(transactions, transactionLinks, receipts, receipt) {
    const linkedElsewhere = new Set(receipts
      .filter((entry) => Number(entry.id) !== Number(receipt.id))
      .map((entry) => Number(entry["TRANSACTION ID"]))
      .filter(Boolean));
    const activityMatched = new Set(transactionLinks
      .map((link) => Number(link["TRANSACTION ID"])));
    return transactions
      .filter((transaction) =>
        String(transaction["ACCOUNT ID"]) === String(receipt["ACCOUNT ID"]) &&
        transaction.DIRECTION === "Outcome" &&
        !activityMatched.has(Number(transaction.id)) &&
        (!linkedElsewhere.has(Number(transaction.id)) ||
          Number(transaction.id) === Number(receipt["TRANSACTION ID"])))
      .map((transaction) => ({
        transaction,
        candidate: receiptMatchCandidate(transaction, receipt),
      }))
      .sort((left, right) =>
        right.candidate.score - left.candidate.score ||
        (left.candidate.amountDifference ?? Number.POSITIVE_INFINITY) -
          (right.candidate.amountDifference ?? Number.POSITIVE_INFINITY) ||
        (left.candidate.dayDifference ?? Number.POSITIVE_INFINITY) -
          (right.candidate.dayDifference ?? Number.POSITIVE_INFINITY))
      .slice(0, 30)
      .map(({ transaction, candidate }) => ({
        transaction,
        suggested: candidate.amountDifference !== null &&
          candidate.amountDifference <= 1 &&
          (candidate.merchantCoverage > 0 || candidate.cardSuffixMatches ||
            (candidate.dayDifference !== null && candidate.dayDifference <= 14)),
        reasons: candidate.reasons,
      }));
  }

  return { receiptMatchCandidate, matchingTransactions };
});
