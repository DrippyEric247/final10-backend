const {
  buildAllowedOrigins,
  isOriginAllowed,
  resolveCorsOrigin,
  isVercelAppOrigin,
  isFinal10VercelPreviewOrigin,
  matchesFinal10VercelSlug,
  isLocalDevOrigin,
  useCorsCredentials,
  createOptionsPreflightMiddleware,
  getCorsRejectReason,
  logCorsRejected,
  splitOriginCsv,
  FINAL10_PRODUCTION_ORIGINS,
} = require('../middleware/cors');

const PREVIEW_ORIGIN = 'https://final10-client-git-beta-drippy.vercel.app';
const ROOT_PREVIEW_ORIGIN = 'https://final10-git-beta-drippyeric247.vercel.app';
const BACKEND_PREVIEW_ORIGIN = 'https://final10-backend-jo1t.vercel.app';

describe('CORS middleware', () => {
  const envSnapshot = { ...process.env };

  afterEach(() => {
    process.env = { ...envSnapshot };
  });

  it('allows final10.app and www', () => {
    expect(isOriginAllowed('https://final10.app')).toBe(true);
    expect(isOriginAllowed('https://www.final10.app')).toBe(true);
    expect(resolveCorsOrigin('https://www.final10.app')).toBe('https://www.final10.app');
  });

  it('allows SavvyTrip and EyeSpySavvy production origins', () => {
    expect(isOriginAllowed('https://savvytrip.app')).toBe(true);
    expect(isOriginAllowed('https://www.savvytrip.app')).toBe(true);
    expect(isOriginAllowed('https://eyespysavvy.app')).toBe(true);
    expect(isOriginAllowed('https://www.eyespysavvy.app')).toBe(true);
    expect(resolveCorsOrigin('https://eyespysavvy.app/')).toBe('https://eyespysavvy.app');
  });

  it('allows localhost on any dev port', () => {
    expect(isLocalDevOrigin('http://localhost:3000')).toBe(true);
    expect(isLocalDevOrigin('http://127.0.0.1:5173')).toBe(true);
    expect(isOriginAllowed('http://localhost:4173')).toBe(true);
  });

  it('allows Final10 Vercel preview deployments in non-production', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.VERCEL_PREVIEW_ORIGIN_PREFIXES;
    expect(isFinal10VercelPreviewOrigin(PREVIEW_ORIGIN)).toBe(true);
    expect(isOriginAllowed(PREVIEW_ORIGIN)).toBe(true);
    expect(isVercelAppOrigin(PREVIEW_ORIGIN)).toBe(true);
  });

  it('allows Final10 Vercel previews in production without ALLOW_VERCEL_PREVIEW_CORS', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOW_VERCEL_PREVIEW_CORS;
    delete process.env.VERCEL_PREVIEW_ORIGIN_PREFIXES;
    expect(isFinal10VercelPreviewOrigin(PREVIEW_ORIGIN)).toBe(true);
    expect(isOriginAllowed(PREVIEW_ORIGIN)).toBe(true);
    expect(resolveCorsOrigin(PREVIEW_ORIGIN)).toBe(PREVIEW_ORIGIN);
  });

  it('blocks unrelated Vercel projects in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOW_VERCEL_PREVIEW_CORS;
    expect(isFinal10VercelPreviewOrigin('https://some-other-project.vercel.app')).toBe(false);
    expect(isOriginAllowed('https://some-other-project.vercel.app')).toBe(false);
    expect(isFinal10VercelPreviewOrigin('https://final10-abc123.vercel.app')).toBe(false);
    expect(isOriginAllowed('https://final10-abc123.vercel.app')).toBe(false);
  });

  it('allows root Final10 Vercel project branch previews (final10-git-*)', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.VERCEL_PREVIEW_ORIGIN_PREFIXES;
    expect(isFinal10VercelPreviewOrigin(ROOT_PREVIEW_ORIGIN)).toBe(true);
    expect(isOriginAllowed(ROOT_PREVIEW_ORIGIN)).toBe(true);
    expect(resolveCorsOrigin(ROOT_PREVIEW_ORIGIN)).toBe(ROOT_PREVIEW_ORIGIN);
  });

  it('allows legacy final10-backend Vercel previews', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.VERCEL_PREVIEW_ORIGIN_PREFIXES;
    expect(isFinal10VercelPreviewOrigin(BACKEND_PREVIEW_ORIGIN)).toBe(true);
    expect(isOriginAllowed(BACKEND_PREVIEW_ORIGIN)).toBe(true);
  });

  it('allows Final10 team-scoped Vercel preview URLs', () => {
    process.env.NODE_ENV = 'production';
    expect(isOriginAllowed('https://final10-drippyeric247s-projects.vercel.app')).toBe(true);
    expect(isOriginAllowed('https://final10-client-drippyeric247s-projects.vercel.app')).toBe(true);
  });

  it('allows final10-beta production Vercel hostname', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOWED_ORIGINS;
    expect(isFinal10VercelPreviewOrigin('https://final10-beta.vercel.app')).toBe(true);
    expect(isOriginAllowed('https://final10-beta.vercel.app')).toBe(true);
  });

  it('parses ALLOWED_ORIGINS JSON arrays', () => {
    process.env.ALLOWED_ORIGINS = '["https://final10.app","https://www.final10.app"]';
    expect(splitOriginCsv(process.env.ALLOWED_ORIGINS)).toEqual([
      'https://final10.app',
      'https://www.final10.app',
    ]);
  });

  it('logs structured CORS rejections without secrets', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    logCorsRejected('https://evil.example.com', getCorsRejectReason('https://evil.example.com'), 'test');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[CORS_REJECTED] origin=https://evil.example.com reason=origin_not_in_allowlist context=test')
    );
    warnSpy.mockRestore();
  });

  it('supports extra preview prefixes via VERCEL_PREVIEW_ORIGIN_PREFIXES', () => {
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_PREVIEW_ORIGIN_PREFIXES = 'final10-client,final10-app';
    expect(isOriginAllowed('https://final10-app-preview.vercel.app')).toBe(true);
  });

  it('blocks unknown origins', () => {
    expect(isOriginAllowed('https://evil.example.com')).toBe(false);
    expect(resolveCorsOrigin('https://evil.example.com')).toBeNull();
  });

  it('parses ALLOWED_ORIGINS with both apex and www while CLIENT_URL stays apex', () => {
    process.env.CLIENT_URL = 'https://final10.app';
    process.env.ALLOWED_ORIGINS = 'https://final10.app,https://www.final10.app';
    const allowed = buildAllowedOrigins();
    expect(allowed.has('https://final10.app')).toBe(true);
    expect(allowed.has('https://www.final10.app')).toBe(true);
    FINAL10_PRODUCTION_ORIGINS.forEach((o) => expect(allowed.has(o)).toBe(true));
  });

  it('OPTIONS preflight returns 204 for allowed final10.app API paths', () => {
    const preflight = createOptionsPreflightMiddleware();
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(key, value) {
        headers[key] = value;
      },
      sendStatus(code) {
        this.statusCode = code;
        return this;
      },
    };
    const req = {
      method: 'OPTIONS',
      headers: {
        origin: 'https://www.final10.app',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
      path: '/api/auth/login',
    };

    let nextCalled = false;
    preflight(req, res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(204);
    expect(headers['Access-Control-Allow-Origin']).toBe('https://www.final10.app');
    expect(headers['Access-Control-Allow-Methods']).toContain('POST');
    expect(headers['Access-Control-Allow-Headers']).toContain('Authorization');
    expect(String(headers['Access-Control-Allow-Origin'])).not.toBe('*');
  });

  it.each(['https://eyespysavvy.app', 'https://www.eyespysavvy.app'])(
    'OPTIONS preflight allows %s for auth and core headers',
    (origin) => {
      const preflight = createOptionsPreflightMiddleware();
      const headers = {};
      const res = {
        statusCode: 200,
        setHeader(key, value) {
          headers[key] = value;
        },
        sendStatus(code) {
          this.statusCode = code;
          return this;
        },
      };
      const req = {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type',
        },
        path: '/api/auth/login',
      };

      let nextCalled = false;
      preflight(req, res, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(false);
      expect(res.statusCode).toBe(204);
      expect(headers['Access-Control-Allow-Origin']).toBe(origin);
      expect(headers['Access-Control-Allow-Methods']).toEqual(
        expect.stringContaining('GET')
      );
      expect(headers['Access-Control-Allow-Methods']).toEqual(
        expect.stringContaining('POST')
      );
      expect(headers['Access-Control-Allow-Methods']).toEqual(
        expect.stringContaining('OPTIONS')
      );
      expect(headers['Access-Control-Allow-Headers']).toContain('Authorization');
      expect(headers['Access-Control-Allow-Headers']).toContain('Content-Type');
      expect(headers['Access-Control-Allow-Credentials']).toBeUndefined();
    }
  );

  it('OPTIONS preflight returns 204 for Final10 Vercel preview on /api/auth/login', () => {
    process.env.NODE_ENV = 'production';
    const preflight = createOptionsPreflightMiddleware();
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(key, value) {
        headers[key] = value;
      },
      sendStatus(code) {
        this.statusCode = code;
        return this;
      },
    };
    const req = {
      method: 'OPTIONS',
      headers: {
        origin: PREVIEW_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
      path: '/api/auth/login',
    };

    preflight(req, res, () => {});
    expect(res.statusCode).toBe(204);
    expect(headers['Access-Control-Allow-Origin']).toBe(PREVIEW_ORIGIN);
  });

  it('OPTIONS preflight returns 204 for root Final10 git preview on /api/analytics/event', () => {
    process.env.NODE_ENV = 'production';
    const preflight = createOptionsPreflightMiddleware();
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(key, value) {
        headers[key] = value;
      },
      sendStatus(code) {
        this.statusCode = code;
        return this;
      },
    };
    const req = {
      method: 'OPTIONS',
      headers: {
        origin: ROOT_PREVIEW_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
      path: '/api/analytics/event',
    };

    preflight(req, res, () => {});
    expect(res.statusCode).toBe(204);
    expect(headers['Access-Control-Allow-Origin']).toBe(ROOT_PREVIEW_ORIGIN);
  });

  it('OPTIONS preflight blocks unrelated Vercel preview', () => {
    process.env.NODE_ENV = 'production';
    const preflight = createOptionsPreflightMiddleware();
    const res = {
      statusCode: 200,
      setHeader() {},
      sendStatus(code) {
        this.statusCode = code;
        return this;
      },
    };
    const req = {
      method: 'OPTIONS',
      headers: {
        origin: 'https://random-other-app.vercel.app',
        'access-control-request-method': 'POST',
      },
      path: '/api/auth/login',
    };

    preflight(req, res, () => {});
    expect(res.statusCode).toBe(403);
  });

  it('does not enable credentials by default', () => {
    delete process.env.CORS_CREDENTIALS;
    expect(useCorsCredentials()).toBe(false);
  });

  it('enables credentials only when CORS_CREDENTIALS=true', () => {
    process.env.CORS_CREDENTIALS = 'true';
    expect(useCorsCredentials()).toBe(true);
  });

  it('strips trailing slash from origins', () => {
    expect(resolveCorsOrigin('https://final10.app/')).toBe('https://final10.app');
  });
});
