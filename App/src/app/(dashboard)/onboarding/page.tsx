'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  CreditCard,
  FileText,
  Users,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import { EmbeddedSignupCard } from '@/components/settings/embedded-signup-card';
import { WhatsAppConfig } from '@/components/settings/whatsapp-config';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function OnboardingPage() {
  const { accountId, canEditSettings } = useAuth();
  const [waConnected, setWaConnected] = useState(false);
  const [hasTemplate, setHasTemplate] = useState(false);
  const [hasContact, setHasContact] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const loadProgress = async (acctId: string) => {
    const supabase = createClient();
    const [waRes, tplRes, contactRes] = await Promise.all([
      supabase
        .from('whatsapp_config')
        .select('status')
        .eq('account_id', acctId)
        .maybeSingle(),
      supabase
        .from('message_templates')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', acctId),
      supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', acctId),
    ]);
    setWaConnected(waRes.data?.status === 'connected');
    setHasTemplate((tplRes.count ?? 0) > 0);
    setHasContact((contactRes.count ?? 0) > 0);
  };

  useEffect(() => {
    if (!accountId) return;
    void loadProgress(accountId);
  }, [accountId]);

  const nextSteps = [
    {
      title: 'Set up Meta payment',
      desc: 'Add a card and GST/tax details in Meta Billing Hub so outbound templates send smoothly.',
      href: '/billing',
      icon: CreditCard,
      done: false,
    },
    {
      title: 'Create or sync templates',
      desc: 'Import existing Meta templates or submit new Marketing, Utility, and Auth templates.',
      href: '/templates',
      icon: FileText,
      done: hasTemplate,
    },
    {
      title: 'Add your contacts',
      desc: 'Import a CSV list or add contacts manually with tags and custom fields.',
      href: '/contacts',
      icon: Users,
      done: hasContact,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Connect Your WhatsApp
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Connect your official WhatsApp Business account in one click via
          Facebook Login, or expand manual developer API credentials below.
        </p>
      </div>

      <EmbeddedSignupCard
        disabled={!canEditSettings}
        connected={waConnected}
        onConnected={() => {
          if (accountId) void loadProgress(accountId);
        }}
      />

      {/* Manual / Developer API credentials (moved here from Settings) */}
      <Card>
        <button
          type="button"
          onClick={() => setManualOpen((prev) => !prev)}
          aria-expanded={manualOpen}
          className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-muted/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Code2 className="size-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Manual / Developer API Connection
              </p>
              <p className="text-xs text-muted-foreground">
                Paste Phone Number ID, WABA ID, Permanent Access Token, and
                Webhook Verify Token directly.
              </p>
            </div>
          </div>
          <ChevronDown
            className={`size-4 shrink-0 text-muted-foreground transition-transform ${
              manualOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {manualOpen && (
          <div className="border-t border-border px-4 py-6 sm:px-6">
            <WhatsAppConfig />
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-foreground">
            Next steps after connecting
          </CardTitle>
          <CardDescription>
            Complete these steps to launch your WhatsApp CRM workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {nextSteps.map((step) => (
            <Link
              key={step.href}
              href={step.href}
              className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4 transition-colors hover:border-primary/40 hover:bg-muted/60"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <step.icon className="size-4" />
                  </span>
                  {step.done && (
                    <CheckCircle2 className="size-4 text-emerald-400" />
                  )}
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {step.title}
                </p>
                <p className="text-xs text-muted-foreground">{step.desc}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                Open
                <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
