'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { SettingsPanelHead } from './settings-panel-head';

interface UsageCounts {
  contacts: number;
  messages: number;
  templates: number;
  members: number;
}

const PLANS = [
  {
    name: 'Starter',
    price: '$0',
    period: '/month',
    badge: 'Current',
    features: [
      'Shared WhatsApp inbox & quick replies',
      'Contacts, tags & sales pipelines',
      'Up to 3 team members',
      'BYOK AI reply assistant',
    ],
  },
  {
    name: 'Growth',
    price: '$29',
    period: '/month',
    badge: 'Coming soon',
    features: [
      'Unlimited broadcasts & templates',
      'Visual flows & scheduled waits',
      'Up to 15 team members',
      'Priority webhook & API throughput',
    ],
  },
  {
    name: 'Scale',
    price: '$79',
    period: '/month',
    badge: 'Coming soon',
    features: [
      'Multi-WABA & coexistence support',
      'Unlimited team members & roles',
      'Dedicated onboarding & SLA',
      'Custom billing & GST invoicing',
    ],
  },
];

export function BillingPanel() {
  const { accountId, account } = useAuth();
  const [usage, setUsage] = useState<UsageCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [metaWabaId, setMetaWabaId] = useState<string | null>(null);

  useEffect(() => {
    if (!accountId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const supabase = createClient();

    (async () => {
      try {
        const [contacts, messages, templates, members, waConfig] =
          await Promise.all([
            supabase
              .from('contacts')
              .select('id', { count: 'exact', head: true })
              .eq('account_id', accountId),
            supabase
              .from('messages')
              .select('id', { count: 'exact', head: true })
              .eq('account_id', accountId),
            supabase
              .from('message_templates')
              .select('id', { count: 'exact', head: true })
              .eq('account_id', accountId),
            supabase
              .from('profiles')
              .select('id', { count: 'exact', head: true })
              .eq('account_id', accountId),
            supabase
              .from('whatsapp_config')
              .select('waba_id')
              .eq('account_id', accountId)
              .maybeSingle(),
          ]);

        if (cancelled) return;
        setUsage({
          contacts: contacts.count ?? 0,
          messages: messages.count ?? 0,
          templates: templates.count ?? 0,
          members: members.count ?? 0,
        });
        setMetaWabaId(waConfig.data?.waba_id ?? null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const metaBillingUrl = metaWabaId
    ? `https://business.facebook.com/billing_hub/accounts?asset_id=${encodeURIComponent(metaWabaId)}`
    : 'https://business.facebook.com/billing_hub/payment_methods';

  const whatsappManagerUrl = metaWabaId
    ? `https://business.facebook.com/wa/manage/home/?waba_id=${encodeURIComponent(metaWabaId)}`
    : 'https://business.facebook.com/wa/manage/home/';

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title="Billing & Meta Payment"
        description="Manage your Connectio workspace plan, live usage, and Meta WhatsApp Business payment setup."
      />

      {/* Meta Account Payment Setup */}
      <Card className="border-emerald-500/25 bg-card">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <CreditCard className="size-5" />
              </span>
              <div>
                <CardTitle className="text-base text-foreground">
                  Meta WhatsApp Payment Setup
                </CardTitle>
                <CardDescription>
                  WhatsApp conversation &amp; template charges are billed
                  directly by Meta to your WhatsApp Business Account — zero
                  markup from Connectio.
                </CardDescription>
              </div>
            </div>
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            >
              {metaWabaId ? `WABA ${metaWabaId}` : 'Connect WABA first'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                title: '1. Add a payment method',
                desc: 'Link a debit/credit card (with international online payments enabled) in Meta Business Billing Hub.',
              },
              {
                title: '2. Set business & tax details',
                desc: 'Add your legal business address and GSTIN / Tax ID so Meta issues compliant invoices.',
              },
              {
                title: '3. Assign to your WABA',
                desc: 'Make sure the payment method is selected under your WhatsApp Business Account billing settings.',
              },
              {
                title: '4. Verify spending status',
                desc: 'Without a valid payment method, Meta blocks outbound Marketing and Utility template broadcasts.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <a
              href={metaBillingUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button className="gap-2 bg-[#1877F2] text-white hover:bg-[#166FE5]">
                Open Meta Billing Hub
                <ExternalLink className="size-3.5" />
              </Button>
            </a>
            <a
              href={whatsappManagerUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button variant="outline" className="gap-2">
                Open WhatsApp Manager
                <ExternalLink className="size-3.5" />
              </Button>
            </a>
          </div>
        </CardContent>
      </Card>

      {/* Live Workspace Usage */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base text-foreground">
            Workspace usage
          </CardTitle>
          <CardDescription>
            Live counts for{' '}
            <span className="font-medium text-foreground">
              {account?.name ?? 'your workspace'}
            </span>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Contacts', value: usage?.contacts ?? 0, icon: Users },
                {
                  label: 'Messages',
                  value: usage?.messages ?? 0,
                  icon: MessageSquare,
                },
                {
                  label: 'Templates',
                  value: usage?.templates ?? 0,
                  icon: FileText,
                },
                {
                  label: 'Team members',
                  value: usage?.members ?? 0,
                  icon: ShieldCheck,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3.5"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <stat.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-xl font-bold tabular-nums text-foreground">
                      {stat.value.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {stat.label}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* SaaS Subscription Plans (ready for Stripe / Razorpay wiring) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">
            Connectio Plans
          </h3>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const isCurrent = plan.badge === 'Current';
            return (
              <Card
                key={plan.name}
                className={isCurrent ? 'border-primary/40 bg-card' : 'bg-card'}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base text-foreground">
                      {plan.name}
                    </CardTitle>
                    <Badge
                      variant={isCurrent ? 'default' : 'outline'}
                      className="text-[11px]"
                    >
                      {plan.badge}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-foreground">
                      {plan.price}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {plan.period}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2 text-xs text-muted-foreground">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    type="button"
                    variant={isCurrent ? 'outline' : 'default'}
                    disabled
                    className="w-full"
                  >
                    {isCurrent
                      ? 'Active plan'
                      : 'Connect Razorpay / Stripe'}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
