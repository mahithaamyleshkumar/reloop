function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function calculateCompatibility(requested, offered, additionalAmount = 0) {
  const requestedPrice = Number(requested.asking_price || 0);
  const offeredPrice = Number(offered.asking_price || 0) + Number(additionalAmount || 0);
  const priceGap = requestedPrice > 0 ? Math.abs(requestedPrice - offeredPrice) / requestedPrice : 1;
  const priceScore = Math.max(0, 45 - priceGap * 45);
  const categoryScore = requested.category_id === offered.category_id ? 25 : 10;
  const conditionWeight = { LIKE_NEW: 5, EXCELLENT: 4, GOOD: 3, FAIR: 2, NEEDS_REPAIR: 1 };
  const conditionGap = Math.abs((conditionWeight[requested.product_condition] || 1) - (conditionWeight[offered.product_condition] || 1));
  const conditionScore = Math.max(0, 20 - conditionGap * 5);
  const locationScore = requested.city && offered.city && requested.city.toLowerCase() === offered.city.toLowerCase() ? 10 : 4;
  return clamp(priceScore + categoryScore + conditionScore + locationScore);
}

function calculateTrustScore(stats) {
  const completed = Math.min(Number(stats.completed_transactions || 0) * 4, 28);
  const rating = Number(stats.average_rating || 0) * 8;
  const verified = Number(stats.is_verified || 0) ? 12 : 4;
  const accountAgeMonths = Math.min(Number(stats.account_age_months || 0), 12);
  const complaintsPenalty = Math.min(Number(stats.valid_complaints || 0) * 12, 36);
  const cancellationPenalty = Math.min(Number(stats.cancelled_transactions || 0) * 3, 15);
  return clamp(20 + completed + rating + verified + accountAgeMonths - complaintsPenalty - cancellationPenalty);
}

function estimatePrice({ originalPrice, purchaseYear, condition, categoryAverage }) {
  const year = new Date().getFullYear();
  const age = Math.max(0, year - Number(purchaseYear || year));
  const conditionFactors = { LIKE_NEW: 0.82, EXCELLENT: 0.72, GOOD: 0.58, FAIR: 0.42, NEEDS_REPAIR: 0.22 };
  const ageFactor = Math.max(0.28, 1 - age * 0.11);
  const base = Number(originalPrice || 0) * (conditionFactors[condition] || 0.5) * ageFactor;
  const blended = categoryAverage ? (base * 0.65 + Number(categoryAverage) * 0.35) : base;
  return {
    minimum: Math.max(100, Math.round(blended * 0.9 / 50) * 50),
    maximum: Math.max(150, Math.round(blended * 1.1 / 50) * 50)
  };
}

module.exports = { calculateCompatibility, calculateTrustScore, estimatePrice };
