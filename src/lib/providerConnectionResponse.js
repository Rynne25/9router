import { AI_PROVIDERS } from "@/shared/constants/providers";

const MAX_RESPONSE_ERROR_LEN = 600;

export function usesAwsCredentialForm(provider) {
  return AI_PROVIDERS[provider]?.credentialForm === "aws";
}

function compactTierEntry(tier) {
  if (!tier || typeof tier !== "object") return tier;
  const { privacyNotice: _privacyNotice, description: _description, ...rest } = tier;
  return rest;
}

function compactSubscriptionInfo(subInfo) {
  if (!subInfo || typeof subInfo !== "object") return subInfo;
  const next = { ...subInfo };
  if (next.currentTier && typeof next.currentTier === "object") {
    next.currentTier = compactTierEntry(next.currentTier);
  }
  if (next.paidTier && typeof next.paidTier === "object") {
    next.paidTier = compactTierEntry(next.paidTier);
  }
  if (Array.isArray(next.allowedTiers)) {
    next.allowedTiers = next.allowedTiers.map(compactTierEntry);
  }
  if (Array.isArray(next.ineligibleTiers)) {
    next.ineligibleTiers = next.ineligibleTiers.map((item) =>
      item && typeof item === "object" && item.tier
        ? { ...item, tier: compactTierEntry(item.tier) }
        : item
    );
  }
  return next;
}

export function toProviderConnectionResponse(connection) {
  const { apiKey, accessToken, refreshToken, idToken, ...rawSafe } = connection;
  const nowMs = Date.now();
  const safe = {};

  for (const [key, value] of Object.entries(rawSafe)) {
    if (key.startsWith("modelLock_")) {
      const lockMs = typeof value === "string" ? Date.parse(value) : Number(value);
      if (!Number.isFinite(lockMs) || lockMs <= nowMs) {
        continue;
      }
    }
    safe[key] = value;
  }

  if (typeof safe.lastError === "string" && safe.lastError.length > MAX_RESPONSE_ERROR_LEN) {
    safe.lastError = `${safe.lastError.slice(0, MAX_RESPONSE_ERROR_LEN)}…`;
  }

  if (!safe.providerSpecificData || typeof safe.providerSpecificData !== "object") {
    return safe;
  }

  let providerSpecificData = safe.providerSpecificData;
  if (usesAwsCredentialForm(connection.provider) && "sessionToken" in providerSpecificData) {
    const { sessionToken: _sessionToken, ...withoutSession } = providerSpecificData;
    providerSpecificData = withoutSession;
  }
  if (providerSpecificData.subscriptionInfo && typeof providerSpecificData.subscriptionInfo === "object") {
    providerSpecificData = {
      ...providerSpecificData,
      subscriptionInfo: compactSubscriptionInfo(providerSpecificData.subscriptionInfo),
    };
  }

  return { ...safe, providerSpecificData };
}
