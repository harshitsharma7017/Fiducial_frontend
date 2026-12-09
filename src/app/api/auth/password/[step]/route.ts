import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_MODE_CODE, DEMO_MODE_MESSAGE } from '@/lib/demo-mode';
import {
  errorResponse,
  forwardingHeaders,
  getApiUrl,
  isSameOrigin,
  upstreamUnavailable,
} from '@/lib/server/bff';
import { isMockApi } from '@/lib/server/mock-mode';
import { ERROR_CODES } from '@/shared';

/**
 * Forgotten password, without sign-in: forwards only its two steps to the API. No session
 * cookie is read or sent.
 */
const STEPS: Record<string, string> = {
  forgot: 'forgot-password',
  reset: 'reset-password',
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ step: string }> },
): Promise<Response> {
  const target = STEPS[(await params).step];
  if (!target) return errorResponse(404, ERROR_CODES.NOT_FOUND, 'Not found');
  if (!isSameOrigin(request)) {
    return errorResponse(403, ERROR_CODES.FORBIDDEN, 'Cross-site requests are not allowed');
  }
  if (isMockApi()) return errorResponse(503, DEMO_MODE_CODE, DEMO_MODE_MESSAGE);

  const headers = forwardingHeaders(request);
  headers.set('Content-Type', 'application/json');
  let upstream: Response;
  try {
    upstream = await fetch(`${getApiUrl()}/api/v1/auth/${target}`, {
      method: 'POST',
      headers,
      body: await request.text(),
      cache: 'no-store',
      redirect: 'manual',
    });
  } catch {
    return upstreamUnavailable();
  }
  const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
  for (const name of ['content-type', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
