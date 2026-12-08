import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SlidingWindowRateLimiter,
  verifyCronAuthorization,
  sanitizeCsvCell,
  bulkCustomerImportSchema,
  productInputSchema,
  loginPayloadSchema,
} from '../../src/lib/security';
import {
  normalizeDatabaseError,
  normalizeError,
  formatErrorEnvelope,
  ConflictError,
  NotFoundError,
  ValidationError,
  AuthorizationError,
  AuthenticationError,
  RateLimitError,
} from '../../src/lib/errors';
import { detectSupabaseKeyRole, parseSafeSupabaseUrl } from '../../src/lib/supabase/config';
import {
  buildExternalRedirectUrl,
  isHttpsRequest,
  resolveAuthCookieOptions,
  verifySameOriginRequest,
} from '../../src/lib/supabase/cookie-options';

test('SlidingWindowRateLimiter blocks after maxRequests and resets after window', () => {
  let fakeNow = 10_000;
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 10_000,
    maxRequests: 2,
    now: () => fakeNow,
  });

  const r1 = limiter.consume('client-1');
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = limiter.consume('client-1');
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = limiter.consume('client-1');
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);

  // Advance beyond window
  fakeNow += 10_001;
  const r4 = limiter.consume('client-1');
  assert.equal(r4.allowed, true);
});

test('verifyCronAuthorization enforces constant-time Bearer or x-cron-secret header checks', () => {
  const secret = 'super-strong-cron-secret-2026';

  const bearerReq = new Request('https://example.com/api/internal/scheduled', {
    headers: { authorization: `Bearer ${secret}` },
  });
  assert.equal(verifyCronAuthorization(bearerReq, secret), true);

  const headerReq = new Request('https://example.com/api/internal/scheduled', {
    headers: { 'x-cron-secret': secret },
  });
  assert.equal(verifyCronAuthorization(headerReq, secret), true);

  // Query param must NEVER be accepted
  const queryReq = new Request(`https://example.com/api/internal/scheduled?key=${secret}`);
  assert.equal(verifyCronAuthorization(queryReq, secret), false);

  // Wrong secret or short secret rejected
  const wrongReq = new Request('https://example.com/api/internal/scheduled', {
    headers: { authorization: 'Bearer wrong-secret-value-here' },
  });
  assert.equal(verifyCronAuthorization(wrongReq, secret), false);
  assert.equal(verifyCronAuthorization(bearerReq, 'short'), false);
  assert.equal(verifyCronAuthorization(bearerReq, ''), false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula prefixes without altering safe strings', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(sanitizeCsvCell('+cmd|/C calc'), "'+cmd|/C calc");
  assert.equal(sanitizeCsvCell('-1+1'), "'-1+1");
  assert.equal(sanitizeCsvCell('@HYPERLINK("http://x")'), "'@HYPERLINK(\"http://x\")");
  assert.equal(sanitizeCsvCell('\tmalicious'), "'\tmalicious");
  assert.equal(sanitizeCsvCell('Normal Customer Name'), 'Normal Customer Name');
  assert.equal(sanitizeCsvCell(null), '');
  assert.equal(sanitizeCsvCell(undefined), '');
});

test('Zod schemas validate productInputSchema and bulkCustomerImportSchema properly', () => {
  const validProduct = productInputSchema.safeParse({
    name: 'Ethiopian Yirgacheffe 250g',
    sku: 'COF-ETH-250',
    categoryId: 'cat-1',
    costPrice: 120,
    baseSellingPrice: 185,
    initialQuantity: 25,
  });
  assert.equal(validProduct.success, true);

  const negativePrice = productInputSchema.safeParse({
    name: 'Bad Product',
    sku: 'BAD-1',
    categoryId: 'cat-1',
    costPrice: -5,
    baseSellingPrice: 10,
  });
  assert.equal(negativePrice.success, false);

  const validBulk = bulkCustomerImportSchema.safeParse([
    { name: 'Cairo Cafe', phone: '01001234567', balance: '250.5' },
  ]);
  assert.equal(validBulk.success, true);
  if (validBulk.success) {
    assert.equal(validBulk.data[0].balance, 250.5);
  }

  const emptyBulk = bulkCustomerImportSchema.safeParse([]);
  assert.equal(emptyBulk.success, false);
});

test('parseSafeSupabaseUrl normalizes REST paths and rejects unsafe or invalid URLs', () => {
  assert.equal(
    parseSafeSupabaseUrl('https://utlehmpumyeffgfrexez.supabase.co/rest/v1/')?.origin,
    'https://utlehmpumyeffgfrexez.supabase.co',
  );
  assert.equal(
    parseSafeSupabaseUrl('https://utlehmpumyeffgfrexez.supabase.co/auth/v1/token')?.origin,
    'https://utlehmpumyeffgfrexez.supabase.co',
  );
  assert.equal(parseSafeSupabaseUrl('  https://abc.supabase.co/  ')?.origin, 'https://abc.supabase.co');
  assert.equal(parseSafeSupabaseUrl('javascript:alert(1)'), null);
  assert.equal(parseSafeSupabaseUrl('not-a-url'), null);
  assert.equal(parseSafeSupabaseUrl(undefined), null);
});

test('detectSupabaseKeyRole classifies JWT roles and Supabase prefixes without exposing secrets', () => {
  const mkJwt = (role: string) =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;

  assert.equal(detectSupabaseKeyRole(mkJwt('service_role')), 'service_role');
  assert.equal(detectSupabaseKeyRole(mkJwt('anon')), 'anon');
  assert.equal(detectSupabaseKeyRole('sb_secret_abc123'), 'sb_secret');
  assert.equal(detectSupabaseKeyRole('sb_publishable_abc123'), 'sb_publishable');
  assert.equal(detectSupabaseKeyRole(''), 'missing');
  assert.equal(detectSupabaseKeyRole(null), 'missing');
  assert.equal(detectSupabaseKeyRole('random-opaque-value'), 'unknown');
});

test('normalizeDatabaseError and formatErrorEnvelope map codes and redact 500s in production', () => {
  assert.ok(normalizeDatabaseError({ code: 'P2002' }) instanceof ConflictError);
  assert.ok(normalizeDatabaseError({ code: '23505' }) instanceof ConflictError);
  assert.ok(normalizeDatabaseError({ code: 'P2025' }) instanceof NotFoundError);
  assert.ok(normalizeDatabaseError({ code: 'P2003' }) instanceof ValidationError);
  assert.ok(normalizeDatabaseError({ code: '42501' }) instanceof AuthorizationError);
  assert.ok(normalizeDatabaseError({ code: 'PGRST301' }) instanceof AuthenticationError);

  const busy = normalizeDatabaseError({ code: '57014' });
  assert.equal(busy.statusCode, 503);
  assert.equal(busy.retryable, true);

  const prodEnvelope = formatErrorEnvelope(new Error('SQL syntax leak details'), 'req-123', true);
  assert.equal(prodEnvelope.statusCode, 500);
  assert.equal(prodEnvelope.requestId, 'req-123');
  assert.ok(!prodEnvelope.body.error.includes('SQL syntax leak'));

  const rateEnvelope = formatErrorEnvelope(new RateLimitError(12), 'req-456', true);
  assert.equal(rateEnvelope.statusCode, 429);
  assert.equal(rateEnvelope.retryAfterSeconds, 12);

  // ZodError normalization
  const zodFailure = productInputSchema.safeParse({ name: '' });
  assert.equal(zodFailure.success, false);
  if (!zodFailure.success) {
    const appErr = normalizeError(zodFailure.error);
    assert.equal(appErr.statusCode, 400);
    assert.equal(appErr.code, 'VALIDATION_ERROR');
    assert.ok((appErr.details?.length ?? 0) > 0);
  }
});

test('resolveAuthCookieOptions and isHttpsRequest configure iframe-safe HTTPS cookies and local HTTP cookies', () => {
  const proxiedHttps = new Request('http://localhost:3000/api/auth/login', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  const localHttp = new Request('http://localhost:3000/api/auth/login');
  assert.equal(isHttpsRequest(proxiedHttps), true);
  assert.equal(isHttpsRequest(localHttp), false);

  const httpsOpts = resolveAuthCookieOptions(true, { path: '/', maxAge: 3600 });
  assert.equal(httpsOpts.httpOnly, true);
  assert.equal(httpsOpts.sameSite, 'none');
  assert.equal(httpsOpts.secure, true);
  assert.equal(httpsOpts.partitioned, true);
  assert.equal(httpsOpts.maxAge, 3600);

  const httpOpts = resolveAuthCookieOptions(false, { path: '/', maxAge: 0 });
  assert.equal(httpOpts.httpOnly, true);
  assert.equal(httpOpts.sameSite, 'lax');
  assert.equal(httpOpts.secure, false);
  assert.equal(httpOpts.maxAge, 0);
});

test('verifySameOriginRequest allows matching host/forwarded-host/proxied XHR and blocks cross-site origins', () => {
  const validCloudRun = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://ais-dev-example.europe-west3.run.app',
      'x-forwarded-host': 'ais-dev-example.europe-west3.run.app',
      host: 'localhost:3000',
    },
  });
  assert.equal(verifySameOriginRequest(validCloudRun), true);

  // Nginx proxy rewriting Host to localhost without forwarding X-Forwarded-Host
  const nginxRewrittenHost = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://ais-dev-example.europe-west3.run.app',
      referer: 'https://ais-dev-example.europe-west3.run.app/en/login',
      host: 'localhost:3000',
      'x-requested-with': 'XMLHttpRequest',
      'sec-fetch-site': 'same-origin',
    },
  });
  assert.equal(verifySameOriginRequest(nginxRewrittenHost), true);
  assert.equal(isHttpsRequest(nginxRewrittenHost), true);

  // Next.js dev server normalizing X-Forwarded-Host to localhost:3000
  const nextDevNormalizedHost = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://ais-dev-example.europe-west3.run.app',
      referer: 'https://ais-dev-example.europe-west3.run.app/en/login',
      host: 'localhost:3000',
      'x-forwarded-host': 'localhost:3000',
      'x-forwarded-proto': 'http',
      'x-requested-with': 'XMLHttpRequest',
      'sec-fetch-site': 'same-origin',
    },
  });
  assert.equal(verifySameOriginRequest(nextDevNormalizedHost), true);
  assert.equal(
    buildExternalRedirectUrl(nextDevNormalizedHost, '/en/dashboard').toString(),
    'https://ais-dev-example.europe-west3.run.app/en/dashboard',
  );

  // Cloud Run + container nginx overwriting X-Forwarded-Proto to http on GET navigation
  const cloudRunGetNav = new Request('http://localhost:3000/en/dashboard', {
    method: 'GET',
    headers: {
      host: 'localhost:3000',
      'x-forwarded-host': 'ais-dev-example.europe-west3.run.app',
      'x-forwarded-proto': 'http',
    },
  });
  assert.equal(isHttpsRequest(cloudRunGetNav), true);
  assert.equal(
    buildExternalRedirectUrl(cloudRunGetNav, '/en/login').toString(),
    'https://ais-dev-example.europe-west3.run.app/en/login',
  );

  // Spoofed/mismatched host WITHOUT XHR header must fail
  const missingXhrBehindLocalHost = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://evil.example.com',
      host: 'localhost:3000',
      'x-forwarded-host': 'localhost:3000',
    },
  });
  assert.equal(verifySameOriginRequest(missingXhrBehindLocalHost), false);

  const evilOrigin = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://evil.example.com',
      'x-forwarded-host': 'ais-dev-example.europe-west3.run.app',
      host: 'localhost:3000',
      'x-requested-with': 'XMLHttpRequest',
    },
  });
  assert.equal(verifySameOriginRequest(evilOrigin), false);

  const crossSiteFetch = new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      'sec-fetch-site': 'cross-site',
    },
  });
  assert.equal(verifySameOriginRequest(crossSiteFetch), false);

  // buildExternalRedirectUrl preserves public HTTPS origin behind reverse proxy
  const redirectUrl = buildExternalRedirectUrl(nginxRewrittenHost, '/en/dashboard');
  assert.equal(
    redirectUrl.toString(),
    'https://ais-dev-example.europe-west3.run.app/en/dashboard',
  );

  assert.equal(
    loginPayloadSchema.safeParse({ email: 'user@example.com', password: 'secret' }).success,
    true,
  );
  assert.equal(
    loginPayloadSchema.safeParse({ email: 'not-an-email', password: 'secret' }).success,
    false,
  );
});
