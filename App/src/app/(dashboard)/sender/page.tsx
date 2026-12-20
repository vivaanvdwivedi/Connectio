'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Tags,
  Users,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { extractTemplateVariables } from '@/lib/whatsapp/template-validators';
import type { Broadcast, MessageTemplate, Tag } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

type SenderTab = 'campaigns' | 'quick-send' | 'templates' | 'audience' | 'api';

const STATUS_BADGE: Record<string, string> = {
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  sending: 'border-sky-500/30 bg-sky-500/10 text-sky-400',
  scheduled: 'border-violet-500/30 bg-violet-500/10 text-violet-400',
  draft: 'border-border bg-muted text-muted-foreground',
  failed: 'border-red-500/30 bg-red-500/10 text-red-400',
};

const TEMPLATE_STATUS_BADGE: Record<string, string> = {
  APPROVED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  PENDING: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  REJECTED: 'border-red-500/30 bg-red-500/10 text-red-400',
  PAUSED: 'border-orange-500/30 bg-orange-500/10 text-orange-400',
  DRAFT: 'border-border bg-muted text-muted-foreground',
};

export default function SenderPage() {
  const { accountId, canSendMessages } = useAuth();
  const [tab, setTab] = useState<SenderTab>('campaigns');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [waConnected, setWaConnected] = useState(false);
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [contactCount, setContactCount] = useState(0);
  const [contacts, setContacts] = useState<
    Array<{ id: string; name: string | null; phone: string }>
  >([]);

  // Campaign filters
  const [campaignQuery, setCampaignQuery] = useState('');
  const [campaignStatus, setCampaignStatus] = useState('ALL');

  // Quick Send state
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [sendingQuick, setSendingQuick] = useState(false);

  const loadData = useCallback(async (acctId: string) => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [waRes, bRes, tRes, tagRes, cCountRes, cListRes] =
        await Promise.all([
          supabase
            .from('whatsapp_config')
            .select('status')
            .eq('account_id', acctId)
            .maybeSingle(),
          supabase
            .from('broadcasts')
            .select('*')
            .eq('account_id', acctId)
            .order('created_at', { ascending: false })
            .limit(100),
          supabase
            .from('message_templates')
            .select('*')
            .eq('account_id', acctId)
            .order('name', { ascending: true }),
          supabase
            .from('tags')
            .select('*')
            .eq('account_id', acctId)
            .order('name', { ascending: true }),
          supabase
            .from('contacts')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', acctId),
          supabase
            .from('contacts')
            .select('id, name, phone')
            .eq('account_id', acctId)
            .order('name', { ascending: true, nullsFirst: false })
            .limit(100),
        ]);

      setWaConnected(waRes.data?.status === 'connected');
      setBroadcasts((bRes.data as Broadcast[]) ?? []);
      const tplList = (tRes.data as MessageTemplate[]) ?? [];
      setTemplates(tplList);
      setTags((tagRes.data as Tag[]) ?? []);
      setContactCount(cCountRes.count ?? 0);
      setContacts(cListRes.data ?? []);

      setSelectedTemplateId((prev) => {
        if (prev && tplList.some((tpl) => tpl.id === prev)) return prev;
        return (
          tplList.find((tpl) => tpl.status === 'APPROVED')?.id ??
          tplList[0]?.id ??
          ''
        );
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!accountId) {
      setLoading(false);
      return;
    }
    void loadData(accountId);
  }, [accountId, loadData]);

  const stats = useMemo(() => {
    let sent = 0;
    let delivered = 0;
    let read = 0;
    let replied = 0;
    let failed = 0;
    for (const b of broadcasts) {
      sent += b.sent_count ?? 0;
      delivered += b.delivered_count ?? 0;
      read += b.read_count ?? 0;
      replied += b.replied_count ?? 0;
      failed += b.failed_count ?? 0;
    }
    const deliveryRate = sent > 0 ? Math.round((delivered / sent) * 100) : 0;
    const readRate = delivered > 0 ? Math.round((read / delivered) * 100) : 0;
    return { sent, delivered, read, replied, failed, deliveryRate, readRate };
  }, [broadcasts]);

  const filteredBroadcasts = useMemo(() => {
    const q = campaignQuery.trim().toLowerCase();
    return broadcasts.filter((b) => {
      if (campaignStatus !== 'ALL' && b.status !== campaignStatus) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.template_name.toLowerCase().includes(q)
      );
    });
  }, [broadcasts, campaignQuery, campaignStatus]);

  const approvedTemplates = useMemo(
    () => templates.filter((tpl) => tpl.status === 'APPROVED'),
    [templates],
  );

  const selectedTemplate = useMemo(
    () => templates.find((tpl) => tpl.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  const templateVars = useMemo(
    () =>
      selectedTemplate
        ? extractTemplateVariables(selectedTemplate.body_text ?? '')
        : [],
    [selectedTemplate],
  );

  const previewBody = useMemo(() => {
    if (!selectedTemplate) return '';
    return (selectedTemplate.body_text ?? '').replace(
      /\{\{([A-Za-z0-9_]+)\}\}/g,
      (_match, key: string) => varValues[key]?.trim() || `{{${key}}}`,
    );
  }, [selectedTemplate, varValues]);

  async function handleSyncTemplates() {
    setSyncing(true);
    try {
      const res = await fetch('/api/whatsapp/templates/sync', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to sync templates from Meta.');
        return;
      }
      toast.success('Templates synced from Meta.');
      if (accountId) await loadData(accountId);
    } catch {
      toast.error('Network error while syncing templates.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleQuickSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTemplate) {
      toast.error('Select an approved template first.');
      return;
    }
    const phone = recipientPhone.trim();
    if (!phone) {
      toast.error('Enter a recipient phone number with country code.');
      return;
    }
    const missing = templateVars.find((v) => !varValues[v]?.trim());
    if (missing) {
      toast.error(`Please fill in variable {{${missing}}}.`);
      return;
    }

    setSendingQuick(true);
    try {
      const params = templateVars.map((k) => varValues[k].trim());
      const res = await fetch('/api/whatsapp/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipients: [{ phone, params }],
          template_name: selectedTemplate.name,
          template_language: selectedTemplate.language ?? 'en_US',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to send template message.');
        return;
      }
      const firstResult = Array.isArray(data.results) ? data.results[0] : null;
      if (firstResult?.status === 'failed') {
        toast.error(firstResult.error || 'Meta rejected this send.');
        return;
      }
      toast.success(`Template "${selectedTemplate.name}" sent to ${phone}.`);
      setRecipientPhone('');
      setVarValues({});
    } catch {
      toast.error('Network error while sending message.');
    } finally {
      setSendingQuick(false);
    }
  }

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://my-connectio.vercel.app';

  const curlSnippet = `curl -X POST ${origin}/api/whatsapp/broadcast \\
  -H "Content-Type: application/json" \\
  -d '{
    "template_name": "${selectedTemplate?.name ?? 'welcome_message'}",
    "template_language": "${selectedTemplate?.language ?? 'en_US'}",
    "recipients": [{ "phone": "+919876543210", "params": [] }]
  }'`;

  const webhookUrl = `${origin}/api/whatsapp/webhook`;

  function copyText(text: string, label: string) {
    void navigator.clipboard.writeText(text);
    toast.success(`${label} copied.`);
  }

  const tabs: Array<{ id: SenderTab; label: string; icon: typeof Radio }> = [
    { id: 'campaigns', label: 'Campaigns', icon: Radio },
    { id: 'quick-send', label: 'Quick Send', icon: Send },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'audience', label: 'Audience', icon: Users },
    { id: 'api', label: 'API & Webhooks', icon: Code2 },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Connectio Sender
            </h1>
            <Link href="/onboarding">
              <Badge
                variant="outline"
                className={
                  waConnected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                }
              >
                {waConnected ? (
                  <CheckCircle2 className="mr-1 size-3" />
                ) : (
                  <XCircle className="mr-1 size-3" />
                )}
                {waConnected ? 'WhatsApp Connected' : 'Connect WhatsApp'}
              </Badge>
            </Link>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Unified WhatsApp campaign sender, quick-send composer, template
            library, audience segments, and messaging API hub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={handleSyncTemplates}
            disabled={syncing}
          >
            <RefreshCw className={`size-4 ${syncing ? 'animate-spin' : ''}`} />
            Sync Templates
          </Button>
          <Link href="/broadcasts/new">
            <Button>
              <Plus className="size-4" />
              New Campaign
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Messages sent',
            value: stats.sent.toLocaleString(),
            sub: `${broadcasts.length} campaigns`,
            icon: Send,
          },
          {
            label: 'Delivery rate',
            value: `${stats.deliveryRate}%`,
            sub: `${stats.delivered.toLocaleString()} delivered`,
            icon: CheckCircle2,
          },
          {
            label: 'Read rate',
            value: `${stats.readRate}%`,
            sub: `${stats.read.toLocaleString()} read`,
            icon: MessageCircle,
          },
          {
            label: 'Replies & failed',
            value: stats.replied.toLocaleString(),
            sub: `${stats.failed.toLocaleString()} failed`,
            icon: Sparkles,
          },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {kpi.label}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                  {loading ? '—' : kpi.value}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {loading ? 'Loading...' : kpi.sub}
                </p>
              </div>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <kpi.icon className="size-5" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <item.icon className="size-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : tab === 'campaigns' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={campaignQuery}
                onChange={(e) => setCampaignQuery(e.target.value)}
                placeholder="Search campaigns or templates..."
                className="h-9 pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'completed', 'sending', 'scheduled', 'draft', 'failed'].map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCampaignStatus(st)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      campaignStatus === st
                        ? 'border-primary bg-primary-soft text-primary'
                        : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st}
                  </button>
                ),
              )}
            </div>
          </div>

          {filteredBroadcasts.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <Radio className="mb-3 size-8 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">
                  {broadcasts.length === 0
                    ? 'No campaigns sent yet'
                    : 'No campaigns match your filter'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Launch your first WhatsApp template broadcast to tags, CSVs,
                  or individual contacts.
                </p>
                <Link href="/broadcasts/new" className="mt-4">
                  <Button size="sm">
                    <Plus className="size-4" />
                    Create campaign
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3">
              {filteredBroadcasts.map((b) => {
                const delPct =
                  b.sent_count > 0
                    ? Math.round((b.delivered_count / b.sent_count) * 100)
                    : 0;
                const readPct =
                  b.delivered_count > 0
                    ? Math.round((b.read_count / b.delivered_count) * 100)
                    : 0;
                return (
                  <Link
                    key={b.id}
                    href={`/broadcasts/${b.id}`}
                    className="block rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold text-foreground">
                            {b.name}
                          </h3>
                          <Badge
                            variant="outline"
                            className={`text-[11px] capitalize ${STATUS_BADGE[b.status] ?? STATUS_BADGE.draft}`}
                          >
                            {b.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Template: <code>{b.template_name}</code> (
                          {b.template_language}) · {b.total_recipients} recipients
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(b.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Delivered</span>
                          <span>
                            {b.delivered_count}/{b.sent_count} ({delPct}%)
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-400"
                            style={{ width: `${delPct}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Read</span>
                          <span>
                            {b.read_count}/{b.delivered_count} ({readPct}%)
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-sky-400"
                            style={{ width: `${readPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1 text-xs">
                        <span className="text-muted-foreground">
                          Replies: <strong className="text-foreground">{b.replied_count}</strong>
                        </span>
                        <span className="text-muted-foreground">
                          Failed: <strong className="text-red-400">{b.failed_count}</strong>
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'quick-send' ? (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Template Send</CardTitle>
              <CardDescription>
                Send an approved WhatsApp template directly to a single phone
                number without creating a full campaign.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleQuickSend} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="qs-template">Approved Template</Label>
                  <select
                    id="qs-template"
                    value={selectedTemplateId}
                    onChange={(e) => {
                      setSelectedTemplateId(e.target.value);
                      setVarValues({});
                    }}
                    className="h-10 w-full rounded-lg border border-border bg-muted/40 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                  >
                    {approvedTemplates.length === 0 ? (
                      <option value="">No approved templates found</option>
                    ) : (
                      approvedTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.category} · {tpl.language ?? 'en_US'})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="qs-phone">Recipient Phone (E.164)</Label>
                  <Input
                    id="qs-phone"
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="+919876543210"
                    list="qs-contacts"
                    required
                  />
                  <datalist id="qs-contacts">
                    {contacts.map((c) => (
                      <option key={c.id} value={c.phone}>
                        {c.name ?? c.phone}
                      </option>
                    ))}
                  </datalist>
                </div>

                {templateVars.length > 0 && (
                  <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-xs font-medium text-muted-foreground">
                      Template variables
                    </p>
                    {templateVars.map((key) => (
                      <div key={key} className="space-y-1">
                        <Label htmlFor={`var-${key}`} className="text-xs">
                          {`{{${key}}}`}
                        </Label>
                        <Input
                          id={`var-${key}`}
                          value={varValues[key] ?? ''}
                          onChange={(e) =>
                            setVarValues((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder={`Value for {{${key}}}`}
                          required
                        />
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={
                    sendingQuick ||
                    !canSendMessages ||
                    approvedTemplates.length === 0
                  }
                  className="w-full gap-2"
                >
                  {sendingQuick ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  {sendingQuick ? 'Sending...' : 'Send via WhatsApp'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Live Preview</CardTitle>
              <CardDescription>
                How the recipient will see this message on WhatsApp.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                {selectedTemplate ? (
                  <div className="max-w-[90%] rounded-xl rounded-tl-sm bg-emerald-600/20 border border-emerald-500/30 p-3 text-sm text-foreground">
                    {selectedTemplate.header_content && (
                      <p className="mb-1.5 font-semibold">
                        {selectedTemplate.header_content}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {previewBody}
                    </p>
                    {selectedTemplate.footer_text && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {selectedTemplate.footer_text}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Sync or create an approved template to preview it here.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : tab === 'templates' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {approvedTemplates.length} approved · {templates.length} total
            </p>
            <Link href="/templates">
              <Button variant="outline" size="sm" className="gap-1.5">
                Open Template Studio
                <ExternalLink className="size-3.5" />
              </Button>
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {templates.slice(0, 12).map((tpl) => (
              <Card key={tpl.id}>
                <CardContent className="space-y-2 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-medium text-foreground">{tpl.name}</h3>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[11px]">
                        {tpl.category}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[11px] ${TEMPLATE_STATUS_BADGE[tpl.status ?? 'DRAFT'] ?? TEMPLATE_STATUS_BADGE.DRAFT}`}
                      >
                        {tpl.status ?? 'DRAFT'}
                      </Badge>
                    </div>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {tpl.body_text}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : tab === 'audience' ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
              <div>
                <p className="text-xs text-muted-foreground">Total Contacts</p>
                <p className="text-3xl font-bold text-foreground">
                  {contactCount.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tags.length} tag segments ready for targeting
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/contacts">
                  <Button variant="outline">Manage Contacts</Button>
                </Link>
                <Link href="/broadcasts/new">
                  <Button>Target Audience</Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tags.map((tag) => (
              <Card key={tag.id}>
                <CardContent className="flex items-center gap-3 pt-4">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Tags className="size-4" />
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {tag.name}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Webhook Endpoint</CardTitle>
              <CardDescription>
                Configure this URL in Meta Developer Console for live delivery
                receipts and inbound replies.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5">
                <code className="flex-1 truncate text-xs">{webhookUrl}</code>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => copyText(webhookUrl, 'Webhook URL')}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
              <Link href="/settings?tab=api">
                <Button variant="outline" size="sm" className="gap-1.5">
                  Manage API Keys
                  <ExternalLink className="size-3.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">Quick API Snippet</CardTitle>
                  <CardDescription>
                    Trigger template sends via your Connectio backend.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => copyText(curlSnippet, 'cURL snippet')}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
                {curlSnippet}
              </pre>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
