import { NextResponse, after } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { loadAiConfig } from '@/lib/ai/config';
import { buildConversationContext } from '@/lib/ai/context';
import { generateReply } from '@/lib/ai/generate';
import { logAiUsage } from '@/lib/ai/usage';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { AiError } from '@/lib/ai/types';

const SUMMARY_SYSTEM_PROMPT = `You are a concise CRM assistant. Summarize the WhatsApp conversation below in 2 to 4 short bullet points covering:
- What the customer wants or asked
- Current status / what was replied
- Any clear next step or follow-up needed
Keep it factual, neutral, and under 80 words. Do not invent details.`;

/**
 * POST /api/ai/summarize  (agent+)
 *
 * Body: { conversation_id }
 * Returns: { summary } — concise bullet-point summary generated via the
 * workspace's configured BYOK AI provider.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');

    const userLimit = checkRateLimit(`ai-summary:${userId}`, RATE_LIMITS.aiDraft);
    if (!userLimit.success) return rateLimitResponse(userLimit);

    const accountLimit = checkRateLimit(
      `ai-summary-acct:${accountId}`,
      RATE_LIMITS.aiDraftAccount,
    );
    if (!accountLimit.success) return rateLimitResponse(accountLimit);

    const body = await request.json().catch(() => null);
    const conversationId =
      body && typeof body.conversation_id === 'string' ? body.conversation_id : '';
    if (!conversationId) {
      return NextResponse.json(
        { error: 'conversation_id is required.' },
        { status: 400 },
      );
    }

    const { data: conversation, error: convErr } = await supabase
      .from('conversations')
      .select('id')
      .eq('id', conversationId)
      .maybeSingle();

    if (convErr) {
      return NextResponse.json(
        { error: 'Failed to load conversation.' },
        { status: 500 },
      );
    }
    if (!conversation) {
      return NextResponse.json(
        { error: 'Conversation not found.' },
        { status: 404 },
      );
    }

    const config = await loadAiConfig(supabase, accountId).catch(() => {
      throw new AiError('Stored AI key could not be decrypted.', {
        code: 'key_decrypt_failed',
        status: 400,
      });
    });

    if (!config) {
      return NextResponse.json(
        {
          error: 'Configure your AI provider key in Settings → AI Agents first.',
          code: 'ai_not_configured',
        },
        { status: 400 },
      );
    }

    const messages = await buildConversationContext(supabase, conversationId);
    if (messages.length === 0) {
      return NextResponse.json(
        { error: 'No messages to summarize yet.', code: 'no_messages' },
        { status: 400 },
      );
    }

    const { text, usage } = await generateReply({
      config,
      systemPrompt: SUMMARY_SYSTEM_PROMPT,
      messages,
    });

    after(async () => {
      try {
        await logAiUsage(supabaseAdmin(), {
          accountId,
          conversationId,
          mode: 'draft',
          provider: config.provider,
          model: config.model,
          usage,
        });
      } catch {
        // Non-fatal usage logging.
      }
    });

    return NextResponse.json({ summary: text });
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status },
      );
    }
    return toErrorResponse(err);
  }
}
