'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowRight,
  ExternalLink,
  Loader2,
  MessageCircle,
  Smartphone,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';

declare global {
  interface Window {
    FB?: {
      init: (config: {
        appId: string;
        autoLogAppEvents?: boolean;
        xfbml?: boolean;
        version: string;
      }) => void;
      login: (
        callback: (response: { authResponse?: { code?: string } }) => void,
        options: {
          config_id: string;
          response_type: 'code';
          override_default_response_type: boolean;
          extras?: {
            setup: Record<string, unknown>;
            featureType?: string;
            sessionInfoVersion?: string;
          };
        },
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

interface EmbeddedSignupCardProps {
  disabled?: boolean;
  connected?: boolean;
  onConnected: () => void;
}

const META_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID?.trim() ?? '';
const META_CONFIG_ID = process.env.NEXT_PUBLIC_META_CONFIG_ID?.trim() ?? '';
const SDK_VERSION = 'v21.0';

function loadFacebookSdk(appId: string): Promise<NonNullable<Window['FB']>> {
  return new Promise((resolve, reject) => {
    if (window.FB) {
      window.FB.init({
        appId,
        autoLogAppEvents: true,
        xfbml: false,
        version: SDK_VERSION,
      });
      resolve(window.FB);
      return;
    }

    const existing = document.getElementById('facebook-jssdk');
    window.fbAsyncInit = () => {
      if (!window.FB) {
        reject(new Error('Meta SDK failed to initialize.'));
        return;
      }
      window.FB.init({
        appId,
        autoLogAppEvents: true,
        xfbml: false,
        version: SDK_VERSION,
      });
      resolve(window.FB);
    };

    if (existing) return;

    const script = document.createElement('script');
    script.id = 'facebook-jssdk';
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => reject(new Error('Could not load Meta SDK script.'));
    document.body.appendChild(script);
  });
}

export function EmbeddedSignupCard({
  disabled = false,
  connected = false,
  onConnected,
}: EmbeddedSignupCardProps) {
  const [coexistence, setCoexistence] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [origin, setOrigin] = useState('');
  const handledRedirectCodeRef = useRef(false);
  const sessionIdsRef = useRef<{ wabaId: string; phoneNumberId: string }>({
    wabaId: '',
    phoneNumberId: '',
  });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.facebook.com' &&
        event.origin !== 'https://web.facebook.com'
      ) {
        return;
      }
      try {
        const payload =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return;

        if (payload.event === 'FINISH' || payload.event === 'FINISH_ONLY_WABA') {
          sessionIdsRef.current = {
            wabaId: String(payload.data?.waba_id ?? ''),
            phoneNumberId: String(payload.data?.phone_number_id ?? ''),
          };
        }
      } catch {
        // Ignore unrelated postMessage payloads from Facebook.
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const configured = Boolean(META_APP_ID && META_CONFIG_ID);

  const directMetaUrl =
    configured && origin
      ? `https://www.facebook.com/${SDK_VERSION}/dialog/oauth?` +
        new URLSearchParams({
          client_id: META_APP_ID,
          config_id: META_CONFIG_ID,
          response_type: 'code',
          override_default_response_type: 'true',
          redirect_uri: `${origin}/onboarding`,
        }).toString()
      : '#';

  async function completeSignup(code: string, redirectUri?: string) {
    try {
      const pageUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;
      const res = await fetch('/api/whatsapp/embedded-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          waba_id: sessionIdsRef.current.wabaId || undefined,
          phone_number_id: sessionIdsRef.current.phoneNumberId || undefined,
          coexistence,
          redirect_uri: redirectUri,
          page_url: pageUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to complete WhatsApp connection.');
        return;
      }
      toast.success(
        coexistence
          ? 'WhatsApp Business connected with Coexistence active!'
          : 'WhatsApp Business connected!',
      );
      onConnected();
    } catch {
      toast.error('Network error while connecting WhatsApp Business.');
    } finally {
      setConnecting(false);
    }
  }

  // Handle direct /dialog/oauth redirect back to /onboarding?code=...
  useEffect(() => {
    if (typeof window === 'undefined' || handledRedirectCodeRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code')?.trim();
    if (!code) return;
    handledRedirectCodeRef.current = true;
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    params.delete('code');
    params.delete('state');
    const cleanQuery = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`,
    );
    setConnecting(true);
    void completeSignup(code, redirectUri);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnect() {
    if (!configured) {
      toast.error(
        'Set NEXT_PUBLIC_META_APP_ID and NEXT_PUBLIC_META_CONFIG_ID to enable one-click Facebook login.',
      );
      return;
    }
    sessionIdsRef.current = { wabaId: '', phoneNumberId: '' };
    setConnecting(true);

    try {
      const FB = await loadFacebookSdk(META_APP_ID);
      FB.login(
        (response) => {
          const code = response?.authResponse?.code;
          if (!code) {
            setConnecting(false);
            toast.message('Facebook signup cancelled.');
            return;
          }
          void completeSignup(code);
        },
        {
          config_id: META_CONFIG_ID,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: {},
            sessionInfoVersion: '3',
            ...(coexistence
              ? { featureType: 'whatsapp_business_app_onboarding' }
              : {}),
          },
        },
      );
    } catch (err) {
      setConnecting(false);
      toast.error(
        err instanceof Error ? err.message : 'Could not open Facebook Login.',
      );
    }
  }

  return (
    <Card className="overflow-hidden border-primary/20 bg-gradient-to-b from-card to-card/60">
      <CardContent className="flex flex-col items-center px-6 py-8 text-center sm:px-10">
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
          <span className="size-1.5 rounded-full bg-emerald-400" />
          Official Meta WhatsApp Cloud API
        </span>

        <div className="mt-6 flex items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-xl bg-[#1877F2] text-white shadow-lg shadow-[#1877F2]/25">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6 fill-current"
            >
              <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3Z" />
            </svg>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-5 bg-border" />
            <span className="size-2 rounded-full bg-emerald-400" />
            <span className="h-px w-5 bg-border" />
          </span>
          <span className="flex size-12 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-lg shadow-[#25D366]/25">
            <MessageCircle className="size-6" />
          </span>
        </div>

        <h2 className="mt-5 text-2xl font-bold tracking-tight text-foreground">
          {connected ? 'Reconnect WhatsApp Business' : 'Connect WhatsApp Business'}
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
          Link your official WhatsApp Business number in one click via
          Meta&rsquo;s secure Embedded Signup — no manual API keys required.
        </p>

        {/* 3-step strip */}
        <div className="mt-6 grid w-full max-w-md grid-cols-3 gap-2 text-center">
          {[
            { num: '1', label: 'Click Connect' },
            { num: '2', label: 'Login with Facebook' },
            { num: '3', label: 'Select & Activate' },
          ].map((step) => (
            <div key={step.num} className="flex flex-col items-center gap-1.5">
              <span className="flex size-8 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold text-foreground">
                {step.num}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">
                {step.label}
              </span>
            </div>
          ))}
        </div>

        {/* Coexistence toggle */}
        <div className="mt-6 flex w-full max-w-md items-center justify-between gap-4 rounded-xl border border-border bg-muted/50 px-4 py-3 text-left">
          <div className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 size-4 shrink-0 text-emerald-400" />
            <div>
              <p className="text-sm font-medium text-foreground">
                Keep Personal WhatsApp Active
              </p>
              <p className="text-xs text-muted-foreground">
                Coexistence mode: use your phone app &amp; Connectio
                simultaneously
              </p>
            </div>
          </div>
          <Switch
            checked={coexistence}
            onCheckedChange={setCoexistence}
            disabled={disabled || connecting}
            aria-label="Keep Personal WhatsApp Active"
          />
        </div>

        <Button
          type="button"
          onClick={handleConnect}
          disabled={disabled || connecting}
          className="mt-5 h-11 w-full max-w-md gap-2 bg-[#1877F2] text-sm font-semibold text-white hover:bg-[#166FE5] disabled:opacity-50"
        >
          {connecting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Connecting with Meta...
            </>
          ) : (
            <>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-4 fill-current"
              >
                <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3Z" />
              </svg>
              Continue with Facebook
              <ArrowRight className="size-4" />
            </>
          )}
        </Button>

        {configured ? (
          <a
            href={directMetaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Popup blocked? Open direct Meta window
            <ExternalLink className="size-3" />
          </a>
        ) : (
          <p className="mt-3 text-xs text-amber-400">
            Add <code>NEXT_PUBLIC_META_APP_ID</code> and{' '}
            <code>NEXT_PUBLIC_META_CONFIG_ID</code> to activate one-click signup,
            or use the manual API Credentials form below.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
