import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { encrypt } from '@/lib/whatsapp/encryption';
import { metaApiBase } from '@/lib/whatsapp/meta-version';
import {
  listWabaPhoneNumbers,
  subscribeWabaToApp,
  verifyPhoneNumber,
} from '@/lib/whatsapp/meta-api';
import {
  explainMetaError,
  metaErrorPayload,
} from '@/lib/whatsapp/meta-error-explain';
import {
  isNumericMetaId,
  phoneNumberBelongsToWaba,
} from '@/lib/whatsapp/waba-pairing';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  }
  return _adminClient;
}

interface DebugTokenScope {
  scope?: string;
  target_ids?: string[];
}

interface EmbeddedSignupBody {
  code?: unknown;
  waba_id?: unknown;
  phone_number_id?: unknown;
  coexistence?: unknown;
  redirect_uri?: unknown;
  page_url?: unknown;
}

interface TokenExchangeResponse {
  access_token?: string;
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

function safeRedirectCandidate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function isRedirectUriMismatch(err: TokenExchangeResponse['error']): boolean {
  if (!err) return false;
  return (
    err.error_subcode === 36008 ||
    (typeof err.message === 'string' && /redirect_uri/i.test(err.message))
  );
}

/**
 * POST /api/whatsapp/embedded-signup
 *
 * Exchanges a Meta WhatsApp Embedded Signup OAuth code for an access token,
 * verifies the selected WABA and phone number, subscribes the app to the
 * WABA webhook, and saves the encrypted credentials into `whatsapp_config`.
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin');

    const appId = (process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID)?.trim();
    const appSecret = process.env.META_APP_SECRET?.split(',')[0]?.trim();

    if (!appId || !appSecret) {
      return NextResponse.json(
        {
          error:
            'Embedded Signup is not configured on the server. Set META_APP_ID and META_APP_SECRET.',
        },
        { status: 503 },
      );
    }

    const body = (await request.json().catch(() => null)) as EmbeddedSignupBody | null;
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    const coexistence = body?.coexistence === true;
    const explicitRedirectUri = safeRedirectCandidate(body?.redirect_uri);
    const pageUrl = safeRedirectCandidate(body?.page_url);

    let wabaId = typeof body?.waba_id === 'string' ? body.waba_id.trim() : '';
    let phoneNumberId =
      typeof body?.phone_number_id === 'string' ? body.phone_number_id.trim() : '';

    if (!code) {
      return NextResponse.json(
        { error: 'Missing Meta authorization code.' },
        { status: 400 },
      );
    }

    // 1. Exchange the short-lived OAuth code for a Meta access token.
    //    Direct /dialog/oauth redirects require their exact redirect_uri.
    //    For FB.login JS SDK codes, Meta can expect omitted, pageUrl,
    //    origin+"/", "", or login_success.html depending on Graph version
    //    and Strict Mode — retry only on a redirect_uri mismatch (36008).
    const candidates: Array<string | null> = explicitRedirectUri
      ? [explicitRedirectUri]
      : (() => {
          const list: Array<string | null> = [null];
          if (pageUrl) {
            list.push(pageUrl);
            try {
              const originSlash = `${new URL(pageUrl).origin}/`;
              if (!list.includes(originSlash)) list.push(originSlash);
            } catch {
              // ignore malformed URL
            }
          }
          list.push('');
          list.push('https://www.facebook.com/connect/login_success.html');
          return list;
        })();

    let tokenJson: TokenExchangeResponse = {};
    let tokenOk = false;

    for (const candidate of candidates) {
      const tokenParams = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        code,
      });
      if (candidate !== null) {
        tokenParams.set('redirect_uri', candidate);
      }

      const tokenRes = await fetch(
        `${metaApiBase()}/oauth/access_token?${tokenParams.toString()}`,
        { method: 'GET', cache: 'no-store' },
      );
      tokenJson = (await tokenRes.json().catch(() => ({}))) as TokenExchangeResponse;

      if (tokenRes.ok && tokenJson.access_token) {
        tokenOk = true;
        break;
      }
      if (!isRedirectUriMismatch(tokenJson.error)) {
        break;
      }
    }

    if (!tokenOk || !tokenJson.access_token) {
      console.error('[whatsapp/embedded-signup] token exchange failed:', tokenJson.error);
      return NextResponse.json(
        {
          error:
            tokenJson.error?.message ||
            'Failed to exchange Meta authorization code for an access token.',
        },
        { status: 502 },
      );
    }
    const accessToken = tokenJson.access_token;

    // 2. Discover WABA ID from granular token scopes if not provided by the JS SDK event.
    if (!wabaId || !isNumericMetaId(wabaId)) {
      const debugUrl = new URL(`${metaApiBase()}/debug_token`);
      debugUrl.searchParams.set('input_token', accessToken);
      debugUrl.searchParams.set('access_token', `${appId}|${appSecret}`);
      const debugRes = await fetch(debugUrl.toString(), { cache: 'no-store' });
      const debugJson = (await debugRes.json().catch(() => ({}))) as {
        data?: { granular_scopes?: DebugTokenScope[] };
      };
      const scopes = debugJson.data?.granular_scopes ?? [];
      const wabaScope = scopes.find(
        (s) =>
          s.scope === 'whatsapp_business_management' ||
          s.scope === 'whatsapp_business_messaging',
      );
      const discovered = wabaScope?.target_ids?.[0];
      if (discovered && isNumericMetaId(discovered)) {
        wabaId = discovered;
      }
    }

    if (!wabaId || !isNumericMetaId(wabaId)) {
      return NextResponse.json(
        {
          error:
            'Could not determine your WhatsApp Business Account ID from Meta. Please complete the signup wizard and select a WhatsApp account.',
        },
        { status: 400 },
      );
    }

    // 3. Discover or verify Phone Number ID under that WABA.
    const wabaPhones = await listWabaPhoneNumbers({ wabaId, accessToken });
    if (!phoneNumberId || !isNumericMetaId(phoneNumberId)) {
      phoneNumberId = wabaPhones[0]?.id ?? '';
    }

    if (!phoneNumberId || !isNumericMetaId(phoneNumberId)) {
      return NextResponse.json(
        {
          error:
            'No phone number found in the selected WhatsApp Business Account.',
        },
        { status: 400 },
      );
    }

    if (!phoneNumberBelongsToWaba(wabaPhones, phoneNumberId)) {
      return NextResponse.json(
        {
          error:
            'The selected phone number does not belong to the selected WhatsApp Business Account.',
        },
        { status: 400 },
      );
    }

    // 4. Reject if another Connectio workspace already owns this phone_number_id.
    const { data: claimed } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('account_id')
      .eq('phone_number_id', phoneNumberId)
      .neq('account_id', accountId)
      .maybeSingle();

    if (claimed) {
      return NextResponse.json(
        {
          error:
            'This WhatsApp phone number is already connected to another workspace.',
        },
        { status: 409 },
      );
    }

    // 5. Verify number health and subscribe our Meta App to the WABA webhooks.
    const metaCtx = { phoneNumberId, wabaId };
    let phoneInfo: unknown = null;
    try {
      phoneInfo = await verifyPhoneNumber({ phoneNumberId, accessToken });
    } catch (err) {
      const explained = explainMetaError(err, 'verify_number', metaCtx);
      return NextResponse.json(
        { error: explained.summary, meta: metaErrorPayload(explained) },
        { status: explained.httpStatus },
      );
    }

    let subscribedAppsAt: string | null = null;
    try {
      await subscribeWabaToApp({ wabaId, accessToken });
      subscribedAppsAt = new Date().toISOString();
    } catch (err) {
      const explained = explainMetaError(err, 'subscribe_waba', metaCtx);
      return NextResponse.json(
        { error: explained.summary, meta: metaErrorPayload(explained) },
        { status: explained.httpStatus },
      );
    }

    // 6. Encrypt and persist credentials. Coexistence keeps the phone's
    //    WhatsApp Business App active without requiring a Cloud API PIN /register call.
    const verifyToken =
      process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() ||
      crypto.randomBytes(24).toString('hex');

    const now = new Date().toISOString();
    const { data: existing } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('id')
      .eq('account_id', accountId)
      .maybeSingle();

    const row = {
      phone_number_id: phoneNumberId,
      waba_id: wabaId,
      access_token: encrypt(accessToken),
      verify_token: encrypt(verifyToken),
      status: 'connected',
      connected_at: now,
      registered_at: coexistence ? now : null,
      subscribed_apps_at: subscribedAppsAt,
      last_registration_error: null,
      updated_at: now,
    };

    const dbResult = existing
      ? await supabaseAdmin()
          .from('whatsapp_config')
          .update(row)
          .eq('account_id', accountId)
      : await supabaseAdmin()
          .from('whatsapp_config')
          .insert({
            account_id: accountId,
            user_id: userId,
            ...row,
          });

    if (dbResult.error) {
      console.error('[whatsapp/embedded-signup] DB save failed:', dbResult.error);
      return NextResponse.json(
        { error: 'Connected with Meta, but failed to save credentials.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      connected: true,
      coexistence,
      waba_id: wabaId,
      phone_number_id: phoneNumberId,
      phone_info: phoneInfo,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
