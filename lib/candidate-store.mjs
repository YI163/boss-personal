import crypto from 'node:crypto';

export const STORE_VERSION = 1;

export function hashText(text = '') {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex');
}

export function contactFromText(text = '') {
  const raw = String(text || '');
  const email = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
  const phone = raw.match(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/)?.[0]?.replace(/[- ]/g, '') || '';
  return email || phone;
}

export function candidateKey(parsed) {
  const contact = contactFromText(parsed?.fullText || '');
  if (contact) return contact.toLowerCase();
  const name = String(parsed?.base?.name || '').trim();
  return name ? `name:${name}` : `file:${parsed?.source || 'unknown'}`;
}

function latestSummary(assessment = {}) {
  return {
    rec: assessment.rec || assessment.recommendation?.code || '',
    overall: assessment.overall ?? null,
    evidence: assessment.evidence || '',
    months: assessment.months || {},
    hard: assessment.hard || {},
    business: assessment.business?.score ?? null,
    hr: assessment.hr?.score ?? null,
  };
}

export function emptyStore(job = {}) {
  return {
    version: STORE_VERSION,
    job,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    candidates: {},
  };
}

export function upsertCandidate(store, parsed, assessment, now = new Date().toISOString()) {
  const key = candidateKey(parsed);
  const resumeHash = hashText(parsed?.fullText || JSON.stringify(parsed?.work || []));
  const name = parsed?.base?.name || assessment?.name || parsed?.source || key;
  const contact = contactFromText(parsed?.fullText || '');
  const existing = store.candidates[key];

  if (!existing) {
    store.candidates[key] = {
      key,
      name,
      contact,
      resumeHash,
      firstSeen: now,
      lastSeen: now,
      seenCount: 1,
      latest: latestSummary(assessment),
      revisions: [{ resumeHash, assessedAt: now, latest: latestSummary(assessment) }],
    };
    store.updatedAt = now;
    return store.candidates[key];
  }

  existing.lastSeen = now;
  existing.seenCount += 1;
  existing.name = existing.name || name;
  existing.contact = existing.contact || contact;
  if (existing.resumeHash !== resumeHash) {
    existing.revisions.push({ resumeHash, assessedAt: now, latest: latestSummary(assessment) });
    if (existing.revisions.length > 10) existing.revisions.shift();
    existing.resumeHash = resumeHash;
  }
  existing.latest = latestSummary(assessment);
  store.updatedAt = now;
  return existing;
}

export function buildStore(entries, { job = {}, reset = false, previous = null } = {}) {
  const store = reset || !previous ? emptyStore(job) : previous;
  store.job = job;
  for (const { parsed, assessment } of entries) upsertCandidate(store, parsed, assessment);
  return store;
}
