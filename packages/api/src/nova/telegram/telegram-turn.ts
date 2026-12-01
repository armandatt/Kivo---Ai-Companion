// ─── One Telegram update, start to finish ─────────────────────────────────────
// The surface adapter. It is deliberately not a chain of gates: an update is
// one of three kinds, and each kind has one path.
//
//   command   → the action it names                      (no model)
//   callback  → the prompt option it references          (no model)
//   text      → Understanding (one call, with context)
//               → decideAction (pure)
//               → the same actions the buttons run
//               → the canonical Nova turn: log, evidence, consolidation,
//                 and the Response Brain only when the reply needs wording
//
// Nothing here reads meaning from text, keeps learner state, or remembers
// anything between updates in process memory. What must survive a restart
// (the open prompt, the turn lease, the limits) is in Postgres.

import { progressFacts } from "../product/planning-snapshot";
import { prisma } from "@repo/db/client";
import { checkRateLimit } from "../../services/rateLimit.service";
import { checkRate } from "../../rate-limits/engine";
import { learnerWho } from "../../rate-limits/account";
import { runUnderstandingBrain } from "../brains/understanding-brain";
import { wordFirstUse } from "../brains/first-use-wording";
import { sayInLanguage } from "../brains/language-wording";
import { chooseLanguage, heldAfter, languageLine, scriptLanguage } from "../interaction/language";
import { ensureLearnerTimezone, loadVoicePreferences } from "../adapters/account-preferences-adapter";
import { chooseRegister } from "../decision/register";
import { loadAccountabilityStyle, loadOperatingStyle, loadTone } from "../adapters/operating-style-adapter";
import { decideAction, type ActionContext as DecisionContext, type TurnAction } from "../decision/action-decision";
import { safeReading } from "../decision/interpretation-safety";
import { dayKey, resolveTimezone } from "../engines/learner-calendar";
import { runSetupTurn, setupAsk, SETUP_INTRO } from "../interaction/setup-turn";
import { ensureSetupProfile, loadSetup } from "../product/setup";
import { runNovaOrchestrator } from "../nova-orchestrator";
import { examToOffer } from "../product/exams";
import { loadNovaSession } from "../product/session";
import { loadStudySnapshot } from "../engines/study-snapshot";
import { loadConversationHistory, loadHeldLanguage, loadReplyLanguage, saveAssistantMessage, saveUserMessage } from "../adapters/conversation-adapter";
import type { NovaOrchestratorInput } from "../types/context.types";
import type { AcademicUnderstanding, UnderstandingContext } from "../types/understanding.types";
import {
  acquireTurn, allowAction, claimFirstUse, ensureChannel, markDelivered, releaseFirstUse, markUndeliverable, noteInbound, releaseTurn, spendModelCall,
} from "./channel-store";
import { closeOpenPrompt, loadOpenPrompt, openPrompt, recordPromptMessage, resolvePrompt, type OpenPrompt } from "./prompt-store";
import {
  advise, alternativeFor, askMinutes, askOutcome, changePlan, firstUse, offerSetup, offerStart, pauseOrResume, runOptionAction, setTopicStatusFromWords, showProgress,
  showSettings, showStatus, showToday, showWeek, startFromRequest,
  type ActionContext, type ActionResult,
} from "./telegram-actions";
import { decodeCallback, encodeCallback } from "./telegram-event";
import { NOVA_CHAT_COMMANDS } from "./telegram-client";
import { decodeReminderCallback } from "../proactive/plan-reminder-rules";
import { runReminderTap } from "./reminder-actions";
import { askReminderTitle, reminderTitle, whenReply } from "./personal-reminders";
import { planNotificationsOn } from "./telegram-flags";
import { alternativeReply, clarifyReply, creditsUsedText, firstUseExtras, isFixedText, textFor, withExamOffer } from "./telegram-replies";
import { loadNovaToday } from "../product/today";
import { interpret } from "../interaction/semantics";
import type {
  FailureCategory, InlineButton, PromptKind, TelegramClient, TelegramEvent, TelegramReply, TurnTrace,
} from "./telegram.types";
import { slowestStage } from "./telegram.types";
import { entitlementForLearner, type Entitlement } from "../../billing/entitlements";
import { allowanceFor } from "../../billing/limits";
import { countOnly, spendAiRequest } from "../../billing/usage";
import { reserveForInteraction } from "../../billing/accounting/nova";
import { enforcing } from "../../billing/accounting/targets";
import { withUsageContext } from "../../services/llm-usage";
import { openDraftFromChat } from "../product/builder";

export interface TelegramDeps {
  client:       TelegramClient;
  now?:         () => Date;
  // Public address of the web app, for "Open Nova" buttons. Telegram accepts
  // only https links, so anything else means no link button.
  webUrl?:      string | null;
  // Test seams. Production uses the real brains.
  // When the webhook received this update, so the time it spent before this
  // handler ran is counted in what the learner waited.
  receivedAt?:  number;
  // Called once the reply has been sent. The webhook shows "typing" while a
  // message is handled; it stops here, not when the turn has been recorded.
  onReplied?:   () => void;
  generate?:    Parameters<typeof wordFirstUse>[1];
  understand?:  typeof runUnderstandingBrain;
  // What this chat's account is entitled to (billing/entitlements.ts).
  entitlement?: (chatId: string) => Promise<Pick<Entitlement, "allowance" | "usageKey" | "plan">>;
  respond?:     NovaOrchestratorInput["respond"];
}

type Event = Exclude<TelegramEvent, { kind: "ignored" }>;

const PROMPT_QUESTION: Record<PromptKind, string> = {
  start:           "Start a study session now?",
  nudge:           "Start studying now?",
  session:         "Your session: pause, resume or end it?",
  session_outcome: "How did the study session go?",
  confirm_exam:    "Add this exam?",
  confirm_setup:   "Save what you told me about your term?",
  pick_minutes:    "How many minutes do you have?",
  clarify:         "What do you need?",
  reminder_title:  "What should the reminder say?",
  settings:        "Change a setting?",
  change_plan:     "What to change about today's plan?",
};

function newTrace(event: Event): TurnTrace {
  return {
    correlationId: `tg:${event.updateId ?? "x"}:${event.chatId.slice(-4)}`,
    surface: "telegram", type: event.kind,
    command: event.kind === "command" ? event.command : null,
    profileId: null,
    understanding: { attempted: false, ok: false, ms: 0, confidence: null, kind: null, request: null, clarity: null, changeOfMind: false, intent: null, estInputTokens: 0 },
    decision: null,
    operation: { name: null, ok: null },
    evidence: { kinds: [], consolidationQueued: false },
    response: { generated: false, ok: null, ms: 0, fallback: false },
    send: { status: "skipped", messageId: null, failure: null },
    promptId: null, failure: "none",
    textLength: event.kind === "text" ? event.text.length : 0,
    totalMs: 0,
    timings: { webhookMs: 0, learnerMs: 0, contextMs: 0, understandingMs: 0, decisionMs: 0, actionMs: 0, responseMs: 0, telegramSendMs: 0, replyMs: 0, persistMs: 0, totalMs: 0 },
    modelCalls: 0,
    slowStage: null,
  };
}

function buttonRows(reply: TelegramReply, prompt: OpenPrompt | null, webUrl: string | null | undefined): InlineButton[][] {
  const rows: InlineButton[][] = [];
  if (prompt) {
    const buttons = prompt.options.map(o => ({ text: o.label, callback_data: encodeCallback(prompt.id, o.id) }));
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  }
  if (reply.rows) rows.push(...reply.rows);
  if (reply.link && webUrl && webUrl.startsWith("https://")) {
    rows.push([{ text: reply.link.label, url: `${webUrl}${reply.link.path}` }]);
  }
  return rows;
}

const weekdayIn = (now: Date, zone: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: zone }).format(now);

export async function handleNovaTelegramEvent(event: Event, deps: TelegramDeps): Promise<TurnTrace> {
  const started  = Date.now();
  const received = deps.receivedAt ?? started;
  const now      = deps.now ? deps.now() : new Date();
  const trace   = newTrace(event);
  const { client } = deps;

  // When the reply went out. null: nothing has been sent for this update.
  let repliedAt: number | null = null;
  const finish = (failure?: FailureCategory): TurnTrace => {
    if (failure) trace.failure = failure;
    const ended = Date.now();
    trace.totalMs = ended - started;
    trace.timings.webhookMs = Math.max(0, started - received);
    trace.timings.totalMs   = ended - received;
    trace.timings.replyMs   = (repliedAt ?? ended) - received;
    trace.timings.persistMs = repliedAt === null ? 0 : ended - repliedAt;
    trace.understanding.ms  = trace.timings.understandingMs;
    trace.slowStage = slowestStage(trace.timings);
    console.log(JSON.stringify({ ts: new Date().toISOString(), layer: "nova_telegram", ...trace }));
    return trace;
  };
  // A stage's duration, added to its total. `since` is when it began.
  const spent = (stage: "learnerMs" | "contextMs" | "understandingMs" | "decisionMs" | "actionMs" | "responseMs" | "telegramSendMs", since: number) => {
    trace.timings[stage] += Date.now() - since;
  };
  // Every Telegram API call this update makes, timed together.
  const telegram = async <T>(call: Promise<T>): Promise<T> => {
    const since = Date.now();
    try { return await call; } finally { spent("telegramSendMs", since); }
  };

  // Sends a reply. A reply with choices opens the prompt first, so every
  // button already has something to refer to when it arrives.
  //
  // One update, one reply: whatever path the turn took, the first reply is
  // the only one. A second is a bug in the turn, and is dropped and logged
  // here so the learner never sees two answers to one message.
  let ctx: ActionContext | null = null;
  // When the product action now running began. Its time is counted up to
  // the moment its reply is handed over for sending.
  let actingSince: number | null = null;
  // The fixed lines, in the learner's language once it is known.
  const say = () => textFor(ctx?.language ?? "english");
  // Says a reply Nova's code wrote, in the learner's language. Wording only:
  // within today's budget, never required, and the plain text is the fallback.
  // Only a message the learner typed is reworded. A command or a button tap
  // calls no model: its fixed lines are already in their language, and the
  // plan, the status and the session line go out as code wrote them.
  // `budgetDay` is the learner's local day, for the model budget.
  let budgetDay: string | null = null;
  // The account's plan, read once per turn and only when a model is about to
  // be used. If billing cannot be read, the chat gets Free's allowance: a
  // learner is never refused because of a fault on Kivo's side.
  let plan: Promise<Pick<Entitlement, "allowance" | "usageKey" | "plan">> | null = null;
  // Enforcing Nova credits, the daily meter only counts (billing/usage.ts countOnly).
  const entitled = () => (plan ??= (deps.entitlement ?? entitlementForLearner)(event.chatId)
    .catch(() => ({ plan: "free" as const, allowance: allowanceFor("free"), usageKey: `learner:${event.chatId}` }))
    .then(e => enforcing("nova_credits") ? countOnly(e) : e));
  const factor = async () => (await entitled()).allowance.telegramFactor;
  // One request on the account's daily meter. A fault in the meter allows it.
  // `counted`: the meter took it (for the usage events of the reading).
  let counted = false;
  const accountAllows = async () => {
    const allowed = await (async () => {
      try { return counted = (await spendAiRequest(await entitled())).ok } catch { return true }
    })();
    // Usage accounting: this update's Nova credits, reserved once per update
    // (its reading, wording and rewording settle together). Enforcing, the
    // month's credits decide.
    if (!allowed) return false;
    const admitted = await reserveForInteraction({ feature: "telegram_understanding", idempotencyKey: event.updateId != null ? `telegram:${event.chatId}:${event.updateId}` : undefined });
    if (admitted.refused) { creditsRefused = true; creditsResetAt = admitted.refused.resetsAt; return false; }
    return true;
  };
  let creditsRefused = false;
  let creditsResetAt: string | null = null;
  const inLanguage = async (text: string): Promise<string> => {
    if (event.kind !== "text") return text;
    if (!ctx || ctx.language === "english" || !text.trim() || isFixedText(text, ctx.language)) return text;
    if (!budgetDay || !await spendModelCall(ctx.profileId, "response", budgetDay, await factor())) return text;
    trace.modelCalls++;
    const wording = Date.now();
    const said = await withUsageContext({ feature: "telegram_rewording", isAllowanceCounted: false }, () => sayInLanguage({ text, language: ctx!.language }, deps.generate));
    spent("responseMs", wording);
    trace.language = { language: ctx.language, rendered: said.rendered };
    return said.text;
  };
  // `worded`: the text is already in the learner's language.
  const deliver = async (reply: TelegramReply, worded = false): Promise<void> => {
    if (repliedAt !== null) {
      console.error(`[nova:telegram] ${trace.correlationId} a second reply to one update was dropped`);
      return;
    }
    repliedAt = Date.now();
    if (actingSince !== null) { spent("actionMs", actingSince); actingSince = null; }
    if (!worded) reply = { ...reply, text: await inLanguage(reply.text) };
    let prompt: OpenPrompt | null = null;
    if (ctx && reply.prompt && reply.prompt.options.length > 0) {
      prompt = await openPrompt(ctx.profileId, event.chatId, reply.prompt, now);
      trace.promptId = prompt.id;
    }
    const sent = await telegram(client.sendMessage(event.chatId, reply.text, buttonRows(reply, prompt, deps.webUrl)));
    repliedAt = Date.now();
    deps.onReplied?.();
    if (sent.ok) {
      trace.send = { status: "sent", messageId: sent.messageId, failure: null };
      if (prompt) await recordPromptMessage(prompt.id, sent.messageId);
      if (ctx) await markDelivered(ctx.profileId, now).catch(() => {});
      return;
    }
    trace.send = { status: "failed", messageId: null, failure: sent.kind };
    if (trace.failure === "none") trace.failure = "send_failed";
    // Nobody saw these buttons, so they are not an open question.
    if (prompt && ctx && sent.kind !== "unknown") await closeOpenPrompt(ctx.profileId, "undelivered", now, prompt.id).catch(() => {});
    if (ctx && sent.kind === "blocked") await markUndeliverable(ctx.profileId, now).catch(() => {});
  };

  try {
    // ── Who is this ──────────────────────────────────────────────────────────
    // The chat id selects the learner. It is trusted because the webhook
    // secret was checked before this function was called.
    const user = await prisma.messengerUser.findUnique({
      where:  { platform_platformChatId: { platform: "telegram", platformChatId: event.chatId } },
      select: {
        id: true, displayName: true,
        novaAcademicProfile: {
          select: { id: true, onboardingComplete: true, timezone: true, telegramChannel: { select: { undeliverableSince: true } } },
        },
      },
    });
    let profile: { id: string; onboardingComplete: boolean; timezone: string | null } | null = user?.novaAcademicProfile ?? null;
    // The channel row, read with the learner: null when there is none yet.
    const channel = user?.novaAcademicProfile?.telegramChannel ?? null;

    // In a private chat the sender is the chat. Anything else is not ours.
    if (event.fromId !== null && event.fromId !== event.chatId) {
      if (event.kind === "callback") await telegram(client.answerCallback(event.callbackId, say().stale));
      return finish("forged_callback");
    }

    // ── Still setting up ─────────────────────────────────────────────────────
    // There is nothing to plan from yet. A message can add to the setup
    // (interaction/setup-turn.ts) and a button can confirm what was shown
    // back; everything else is answered with the one thing Nova still needs.
    const settingUp = !profile?.onboardingComplete;
    if (settingUp) {
      const ensured = await ensureSetupProfile(event.chatId);
      if (!ensured) { await deliver({ text: say().finishSetup }); return finish(); }
      profile = { id: ensured.profileId, onboardingComplete: false, timezone: ensured.timezone };
    }
    if (!profile) return finish("internal");
    // No timezone on record: take the one their browser reported at sign-up,
    // if there is one, so their days and their check-ins are drawn right.
    if (!profile.timezone) profile.timezone = await ensureLearnerTimezone(profile, event.chatId).catch(() => null);

    trace.profileId = profile.id;
    // Until this message is read: the language they last wrote in, by the
    // same rule as after it (chooseLanguage), so a reading that never comes
    // does not answer a sentence in the previous message's language. A
    // message in Devanagari says so itself, model or no model.
    // The language they chose for Nova starts the conversation and answers a
    // sentence the reading cannot place; what they write in still wins.
    const voice = await loadVoicePreferences(event.chatId).catch(() => ({ language: null, nickname: null }));
    const preferredLanguage = voice.language;
    const lastLanguage = user ? await loadReplyLanguage(user.id, preferredLanguage ?? "english") : (preferredLanguage ?? "english");
    const heldLanguage = user ? await loadHeldLanguage(user.id).catch(() => null) : null;
    ctx = {
      chatId: event.chatId, profileId: profile.id, timezone: profile.timezone, name: voice.nickname ?? user?.displayName ?? null, now,
      language: event.kind === "text"
        ? (scriptLanguage(event.text) ?? chooseLanguage(null, lastLanguage, event.text, preferredLanguage, { held: heldLanguage }))
        : chooseLanguage(null, lastLanguage, undefined, preferredLanguage, { held: heldLanguage }),
      preferredLanguage, heldLanguage,
    };
    budgetDay = dayKey(now, resolveTimezone(profile.timezone));
    // The row is made once, and "reachable again" is written only when the
    // chat had been marked unreachable: most updates need neither.
    if (!channel || settingUp) await ensureChannel(profile.id);
    if (!channel || channel.undeliverableSince !== null) await noteInbound(profile.id);

    // One chat cannot flood the system with taps and commands. Over the
    // limit, the update is dropped without a reply.
    if (!await allowAction(profile.id, now)) {
      if (event.kind === "callback") await telegram(client.answerCallback(event.callbackId, say().rateLimited));
      return finish("rate_limited");
    }
    spent("learnerMs", started);

    const report = (result: ActionResult) => {
      trace.operation = result.operation;
      if (!result.operation.ok && trace.failure === "none") trace.failure = "operation_failed";
      return result.reply;
    };

    // ── A button ─────────────────────────────────────────────────────────────
    // A reminder's own buttons (M3): not a prompt, re-checked on every tap.
    const reminderTap = event.kind === "callback" ? decodeReminderCallback(event.data) : null;
    if (event.kind === "callback" && reminderTap) {
      trace.decision = `reminder:${reminderTap.code.kind}`;
      await telegram(client.answerCallback(event.callbackId)).catch(() => {});
      const acting = Date.now();
      const result = await runReminderTap(ctx, reminderTap.occurrenceId, reminderTap.code);
      spent("actionMs", acting);
      if (result.clear && event.messageId !== null) await telegram(client.clearButtons(event.chatId, event.messageId)).catch(() => {});
      await deliver(report(result));
      return finish();
    }

    if (event.kind === "callback") {
      const ref = decodeCallback(event.data);
      const resolved = ref ? await resolvePrompt(profile.id, ref.promptId, ref.optionId, "callback", now) : null;
      if (!resolved || !resolved.ok) {
        // Old, already answered, or not this learner's. Nothing happens.
        await telegram(Promise.all([
          client.answerCallback(event.callbackId, say().stale),
          event.messageId !== null ? client.clearButtons(event.chatId, event.messageId) : null,
        ]));
        return finish(!resolved || resolved.reason === "unknown" ? "forged_callback" : "stale_prompt");
      }
      trace.promptId = ref!.promptId;
      trace.decision = `option:${resolved.option.action.type}`;
      // The tap is acknowledged and its buttons cleared while the action
      // runs: neither depends on the other, and the tap is already resolved.
      const acknowledged = telegram(Promise.all([
        client.answerCallback(event.callbackId),
        event.messageId !== null ? client.clearButtons(event.chatId, event.messageId) : null,
      ])).catch(() => {});
      const acting = Date.now();
      const result = await runOptionAction(resolved.option.action, ctx);
      spent("actionMs", acting);
      await acknowledged;
      await deliver(report(result));
      return finish();
    }

    // ── A command ────────────────────────────────────────────────────────────
    // The chat's command menu is set when it is linked. A chat linked before
    // a command was added keeps the older menu, so /start and /help (the
    // learner asking what there is) set it again, for this chat only: Rex
    // chats on the same bot keep theirs. After the reply, and a courtesy:
    // its failure changes nothing.
    const refreshMenu = async () => {
      if (event.kind !== "command" || (event.command !== "start" && event.command !== "help")) return;
      await telegram(client.setChatCommands(event.chatId, NOVA_CHAT_COMMANDS))
        .catch(err => console.error(`[nova:telegram] ${trace.correlationId} command menu not refreshed:`, (err as Error).message));
    };

    if (event.kind === "command" && settingUp) {
      trace.decision = `command:${event.command}:setup`;
      const view = await loadSetup(event.chatId, now);
      await deliver(setupAsk(view, event.command === "start" || (view?.subjects.length ?? 0) === 0 ? SETUP_INTRO : "I can't plan for you yet. "));
      await refreshMenu();
      return finish();
    }
    if (event.kind === "command") {
      trace.decision = `command:${event.command}`;
      actingSince = Date.now();
      switch (event.command) {
        case "start": {
          // The first message in this chat is the mentor's, from the record.
          // After that, /start is simply "what now".
          const first = await claimFirstUse(profile.id, now);
          if (!first) { await deliver(report(await showToday(ctx, null))); break; }
          trace.decision = "command:start:first_use";
          const zone = resolveTimezone(profile.timezone);
          const reply = report(await firstUse(ctx, async (decision, hasButtons, activeReality, daysUntilNextExam) => {
            // Wording is optional: within today's budget, and never required.
            if (!await spendModelCall(profile!.id, "response", dayKey(now, zone), await factor())) return decision.fallback;
            if (actingSince !== null) { spent("actionMs", actingSince); actingSince = null; }
            trace.modelCalls++;
            const wording = Date.now();
            const wordingInput = {
              decision, hasButtons, studentName: ctx!.name, language: ctx!.language,
              register:       chooseRegister({ emotion: "neutral", daysUntilNextExam, activeReality, accountability: await loadAccountabilityStyle(event.chatId), tone: await loadTone(event.chatId) }),
              operatingStyle: await loadOperatingStyle(event.chatId),
            };
            const worded = await withUsageContext({ feature: "telegram_first_use", isAllowanceCounted: false }, () => wordFirstUse(wordingInput, deps.generate));
            spent("responseMs", wording);
            trace.response = { generated: true, ok: worded.generated, ms: Date.now() - wording, fallback: !worded.generated };
            return worded.text;
          }));
          // What Nova will and won't send, the timezone, and plan
          // notifications offered (M9): fixed lines after Nova's words.
          // Offered beside a plain recommendation only: never over a running
          // session, and never when the record says not to push.
          const extras = firstUseExtras(ctx.language, profile.timezone, planNotificationsOn() && reply.prompt?.kind === "start");
          const withExtras: TelegramReply = {
            ...reply, text: `${reply.text}\n\n${extras.text}`,
            ...(reply.prompt && extras.option ? { prompt: { ...reply.prompt, options: [...reply.prompt.options, { id: "j", ...extras.option }] } } : {}),
          };
          // One wording call for this message: a fallback goes out as it is.
          await deliver(withExtras, trace.response.generated);
          // Nobody saw it: the chat has still not had its first message.
          if (trace.send.status !== "sent") await releaseFirstUse(profile.id, now);
          break;
        }
        case "help":     await deliver({ text: say().help }); break;
        case "today":    await deliver(report(await showToday(ctx, null))); break;
        case "focus":
        case "study":    await deliver(report(await offerStart(ctx, event.argument || null))); break;
        case "done":     await deliver(report(await askOutcome(ctx, null))); break;
        case "status":   await deliver(report(await showStatus(ctx))); break;
        case "week":     await deliver(report(await showWeek(ctx))); break;
        case "progress": await deliver(report(await showProgress(ctx))); break;
        case "settings": await deliver(report(await showSettings(ctx))); break;
        case "remind":   await deliver(report(await runOptionAction({ type: "reminder_new" }, ctx))); break;
        default:         await deliver({ text: say().webOnly, link: { label: "Open Nova", path: "/home" } });
      }
      await refreshMenu();
      return finish();
    }

    if (event.kind === "unsupported") {
      await deliver({ text: event.reason === "unknown_command" ? say().unknownCommand : say().notText });
      return finish();
    }

    // ── A reminder's title (M7): the message is the title, taken as typed. ──
    // Protocol, like a button: no model, no credit, no reading.
    if (event.kind === "text" && !settingUp) {
      const open = await loadOpenPrompt(profile.id, now);
      if (open?.kind === "reminder_title") {
        trace.decision = "reminder_title";
        await closeOpenPrompt(profile.id, "command", now, open.id);
        const title = reminderTitle(event.text);
        await deliver(title ? whenReply(ctx, title) : askReminderTitle().reply, true);
        trace.operation = { name: "reminder_title", ok: title !== null };
        return finish();
      }
    }

    // ── Words ────────────────────────────────────────────────────────────────
    const limited = Date.now();
    const limit = await checkRateLimit(event.chatId);
    if (!limit.allowed) { await deliver({ text: say().rateLimited }); return finish("rate_limited"); }
    // The account's AI rate, shared with the web, the extension and MCP
    // (rate-limits ai.account): a message here is a model call like any other.
    if (!(await checkRate("ai.account", await learnerWho(event.chatId))).allowed) { await deliver({ text: say().rateLimited }); return finish("ai_rate_limited"); }
    if (!await acquireTurn(profile.id, now)) { await deliver({ text: say().busy }); return finish("busy"); }

    try {
      const zone = resolveTimezone(profile.timezone);
      const day  = dayKey(now, zone);
      // Reading the message is the request the account's daily allowance
      // counts; the chat's own cap is inside it.
      if (!await spendModelCall(profile.id, "understanding", day, await factor()) || !await accountAllows()) {
        await deliver({ text: creditsRefused ? creditsUsedText(ctx!.language, creditsResetAt, profile.timezone) : say().budget });
        return finish(creditsRefused ? "nova_allowance_exhausted" : "budget_exhausted");
      }
      spent("learnerMs", limited);
      const gathering = Date.now();

      // Setup is not finished: the message can only add to it.
      if (settingUp) {
        // The row read at the top, unless this update is what created it.
        const row = user ?? await prisma.messengerUser.findUnique({
          where: { platform_platformChatId: { platform: "telegram", platformChatId: event.chatId } }, select: { id: true },
        });
        trace.understanding.attempted = true;
        trace.modelCalls++;
        const history = row ? await loadConversationHistory(row.id) : [];
        spent("contextMs", gathering);
        const reading = Date.now();
        const turn = await withUsageContext({ feature: "telegram_onboarding", isAllowanceCounted: counted }, () => runSetupTurn({ ctx: ctx!, text: event.text, history, understand: deps.understand }));
        spent("understandingMs", reading);
        trace.understanding.ok   = turn.decision !== "unreadable";
        trace.understanding.kind = turn.kind;
        trace.decision           = turn.decision;
        if (!turn.ok && turn.decision === "unreadable") trace.failure = "understanding_malformed";
        if (row) {
          await saveUserMessage(row.id, event.text, { intent: "general_chat", emotion: "neutral", signals: [], surface: "telegram", language: turn.language, languageHeld: ctx?.heldLanguage ?? null }, now)
            .then(() => saveAssistantMessage(row.id, turn.reply.text, "nova_setup", {}, now))
            .catch(err => console.error(`[nova:telegram] ${trace.correlationId} conversation log failed`, err));
        }
        await deliver(turn.reply);
        return finish();
      }

      // Before reading the message: what is true right now.
      // Three independent reads, together. The learner's row was read at the
      // top of the turn and is not read again.
      const userRow = user ? { id: user.id } : null;
      const [session, prompt, history] = await Promise.all([
        loadNovaSession(event.chatId, now),
        loadOpenPrompt(profile.id, now),
        userRow ? loadConversationHistory(userRow.id) : Promise.resolve([]),
      ]);
      spent("contextMs", gathering);
      const context: UnderstandingContext = {
        today:        `${weekdayIn(now, zone)} ${day}`,
        session:      session ? (session.status === "paused" ? "paused" : "running") : "none",
        sessionTopic: session?.topicName ?? null,
        openPrompt:   prompt ? { question: PROMPT_QUESTION[prompt.kind], options: prompt.options.map(o => ({ id: o.id, label: o.label })) } : null,
      };

      // The one reading of this message.
      let read: AcademicUnderstanding;
      const readStarted = Date.now();
      trace.understanding.attempted = true;
      trace.modelCalls++;
      trace.understanding.estInputTokens = Math.round((event.text.length + 6200) / 4);
      try {
        read = await withUsageContext({ feature: "telegram_understanding", isAllowanceCounted: counted }, () => (deps.understand ?? runUnderstandingBrain)(event.text, history, context));
      } catch (err) {
        spent("understandingMs", readStarted);
        console.error(`[nova:telegram] ${trace.correlationId} understanding failed:`, (err as Error).message);
        await deliver({ text: say().notUnderstood });
        return finish("understanding_failed");
      }
      spent("understandingMs", readStarted);
      const deciding = Date.now();
      if (read.malformed) {
        // Unreadable output proposes nothing, so nothing is done.
        await deliver({ text: say().notUnderstood });
        return finish("understanding_malformed");
      }
      // What of that reading may be used at all. Everything below, the
      // decision and the evidence alike, sees only this.
      const safe = safeReading(read, { today: day });
      // This reply is in the language the message was written in.
      const choice = { requested: safe.request?.languageRequest ?? null, held: ctx.heldLanguage ?? null };
      ctx.language = chooseLanguage(safe.request?.language, ctx.language, event.text, ctx.preferredLanguage, choice);
      ctx.heldLanguage = heldAfter(choice, ctx.preferredLanguage ?? null);
      // The log records the language this reply was given in, and a request
      // still in force, so the next message follows the conversation as it now is.
      const understanding = safe.request ? { ...safe, request: { ...safe.request, language: ctx.language, languageRequest: ctx.heldLanguage } } : safe;
      trace.understanding.ok           = true;
      trace.understanding.intent       = understanding.intent;
      trace.understanding.request      = understanding.request?.action ?? null;
      trace.understanding.confidence   = understanding.request?.confidence ?? null;
      trace.understanding.clarity      = understanding.request?.clarity ?? null;
      trace.understanding.changeOfMind = understanding.request?.changeOfMind ?? false;

      // What kind of message it is, and which parts of the record a reply
      // to it can use. It describes; the decision below is what acts.
      const interaction = interpret(understanding);
      trace.understanding.kind = interaction.kind;

      const decision = decideAction(understanding, { session: context.session, prompt: promptFacts(prompt) });
      trace.decision = `${decision.action.type}:${decision.reason}`;
      spent("decisionMs", deciding);

      // The action, through the same functions the buttons use.
      const acting = Date.now();
      const acted = await act(decision.action, ctx, prompt, understanding, now);
      spent("actionMs", acting);
      let reply: TelegramReply | null = acted ? report(acted) : null;

      // Noise: answered, and nothing else. It does not enter the canonical
      // turn, so no signal, evidence or state can come of it. Only the
      // conversation log records that it was said.
      if (understanding.request?.clarity === "unintelligible") {
        const text = reply?.text ?? say().clarifyOpen;
        if (userRow) {
          await saveUserMessage(userRow.id, event.text, { intent: "general_chat", emotion: "neutral", signals: [], surface: "telegram", language: understanding.request?.language ?? null, languageHeld: understanding.request?.languageRequest ?? null }, now)
            .then(() => saveAssistantMessage(userRow.id, text, "nova_clarify", {}, now))
            .catch(err => console.error(`[nova:telegram] ${trace.correlationId} conversation log failed`, err));
        }
        await deliver(reply ?? { text });
        return finish();
      }

      // An exam the student dated, for a subject of theirs that has none on
      // that day: offer to add it.
      if (decision.proposeExam) {
        const snapshot = await loadStudySnapshot(event.chatId);
        const offer = examToOffer(decision.proposeExam, snapshot.subjects, snapshot.upcomingExams);
        if (offer) reply = withExamOffer(reply ?? { text: "" }, offer);
      }

      // The canonical Nova turn: the message is logged, evidence is built
      // and consolidated, state is updated. The Response Brain speaks only
      // when the decision calls for wording, the action it would describe
      // actually happened, and today's budget allows it.
      const plain    = reply?.text.trim() ?? "";
      const happened = acted === null || acted.operation.ok;
      const generate = decision.generate && happened && await spendModelCall(profile.id, "response", day, await factor());
      const explaining = decision.action.type === "explain";
      // Progress questions are answered from the learner's record (planner v2).
      const progress = interaction.kind === "status_request" || interaction.kind === "learner_question" || understanding.intent === "progress_check"
        ? await progressFacts(ctx.profileId, now).catch(() => [] as string[]) : [];
      const english  = plain || (explaining ? say().explainFallback : say().converseFallback);
      // The reply, whoever words it: these buttons, this link.
      const shell = (text: string): TelegramReply => ({ ...(reply ?? {}), text });
      // A reply that the Response Brain will not word is said in the
      // learner's language here, so the log holds what they were sent.
      const fallback = generate ? english : await inLanguage(english);
      const inTheirLanguage = languageLine(ctx.language);
      const told = (directive: string) => inTheirLanguage ? `${directive}\n${inTheirLanguage}` : directive;

      // A reply that code already wrote is sent now. The canonical turn
      // below records the message (log, evidence, consolidation) and cannot
      // change what was said or done, so the learner is not kept waiting for
      // it. It still runs, and is still awaited, before this update ends.
      if (!generate) await deliver(shell(fallback), true);

      try {
        // The Response Brain's wording, when there is any: on the chat's own
        // budget, not the account's allowance.
        const turn = await withUsageContext({ feature: "telegram_reply", isAllowanceCounted: false }, () => runNovaOrchestrator({
          platformChatId:   event.chatId,
          text:             event.text,
          timestamp:        now,
          understanding,
          awaitPersistence: true,
          sessionCommands:  "surface",
          respond:          deps.respond,
          focus:            { needs: interaction.needs, facts: [...(acted?.facts ?? []), ...progress], ...(explaining ? { mode: "explain" as const } : {}) },
          ...(generate
            ? {
                responseFallback: fallback,
                directive: told(plain
                  ? `Nova's system already did or offered exactly this, and nothing else: "${plain.slice(0, 400)}". Say it in your own words in at most three short sentences. Buttons for the next step are attached, so do not list options. Do not say anything else was started, ended, saved, added or scheduled, and do not state a date, a number of days or any other figure that is not in that sentence or the context above.`
                  : explaining ? EXPLAINED_ONLY : NOTHING_WAS_DONE),
                // Worded: sent the moment the wording exists, before the
                // turn is recorded.
                hooks: { beforeResponse: () => { trace.modelCalls++; }, reply: (text: string) => deliver(shell(text), true) },
              }
            : { scriptedReply: fallback }),
        }));
        trace.response = {
          generated: turn.trace?.responseGenerated ?? false,
          ok:        turn.trace?.responseGenerated ? turn.trace.responseOk : null,
          ms:        turn.trace?.responseGenerated ? turn.trace.responseMs ?? 0 : 0,
          fallback:  turn.trace?.responseGenerated === true && turn.trace.responseOk === false,
        };
        if (generate) {
          trace.timings.contextMs  += turn.trace?.contextMs ?? 0;
          trace.timings.responseMs += turn.trace?.responseMs ?? 0;
        }
        if (trace.response.fallback) trace.failure = "response_failed";
        trace.evidence = { kinds: turn.trace?.evidenceKinds ?? [], consolidationQueued: turn.trace?.consolidationQueued ?? false };
      } catch (err) {
        // The action above already happened and stands.
        console.error(`[nova:telegram] ${trace.correlationId} turn failed after the action:`, (err as Error).message);
        trace.failure = "internal";
      }

      // The turn failed before it had a reply: say what the action was.
      if (repliedAt === null) await deliver(shell(fallback), true);
      return finish();
    } finally {
      await releaseTurn(profile.id);
    }
  } catch (err) {
    console.error(`[nova:telegram] ${trace.correlationId} failed:`, err);
    trace.failure = "internal";
    // Never claim success. One plain line, best effort, and only when this
    // update has not been answered already.
    if (repliedAt === null) {
      if (event.kind === "callback") await client.answerCallback(event.callbackId, say().failed).catch(() => {});
      else await client.sendMessage(event.chatId, say().failed).catch(() => {});
    }
    return finish();
  }
}

// Said to the Response Brain on a turn with no product action, so that a
// reply cannot claim one.
const NOTHING_WAS_DONE =
  "Nova's system took no action this turn: nothing was started, paused, ended, saved, added or scheduled, and no reminder was set. Do not say or imply otherwise, do not promise to do anything later (remind, check in, message, follow up), and do not offer to do something this chat has no button for. Say nothing about how the student feels or what they usually do unless they said it in this message or it is in the context above. Do not state a date, a number of days or any other figure that is not written in the context above. Reply in at most three short sentences.";

const EXPLAINED_ONLY =
  "Nova's system took no action this turn: nothing was started, saved, added or scheduled. Do not say or imply otherwise.";

// The open prompt as the decision sees it: which options exist and what each
// one is. Read from Nova's own record, never from the message.
function promptFacts(prompt: OpenPrompt | null): DecisionContext["prompt"] {
  if (!prompt) return null;
  return {
    kind: prompt.kind,
    options: prompt.options.map(o => ({ id: o.id, type: o.action.type, minutes: o.action.type === "start" ? o.action.minutes : null })),
  };
}

// What a decided action runs. null: the turn is a conversation and has no
// product action.
async function act(
  action:        TurnAction,
  ctx:           ActionContext,
  prompt:        OpenPrompt | null,
  understanding: AcademicUnderstanding,
  now:           Date,
): Promise<ActionResult | null> {
  switch (action.type) {
    case "answer_prompt": {
      if (!prompt) return null;
      // The same single-use resolution a tap goes through: if a tap got
      // there first, this answer changes nothing.
      const resolved = await resolvePrompt(ctx.profileId, prompt.id, action.optionId, "text", now);
      if (!resolved.ok) return { reply: { text: textFor(ctx.language).stale }, operation: { name: "answer_prompt", ok: false } };
      return runOptionAction(resolved.option.action, ctx);
    }
    case "show_today":     return showToday(ctx, action.minutes);
    case "offer_start":    return offerStart(ctx, action.topic, action.minutes);
    case "start_session":  return startFromRequest(ctx, action.topic, action.minutes);
    case "pause_session":  return pauseOrResume(ctx, "pause");
    case "resume_session": return pauseOrResume(ctx, "resume");
    case "ask_outcome":    return askOutcome(ctx, action.stated);
    case "show_status":    return showStatus(ctx);
    case "show_week":      return showWeek(ctx);
    case "show_progress":  return showProgress(ctx);
    case "set_topic_status": return setTopicStatusFromWords(ctx, action.topic, action.status);
    case "change_plan":    return changePlan(ctx, action.topic, action.minutes);
    case "defer":          return runOptionAction({ type: action.until === "tomorrow" ? "not_today" : "later" }, ctx);
    case "something_else": {
      // A topic they named is what they want instead: matched to their own
      // subjects and topics, never answered with the next block of the plan.
      if (understanding.topic !== null) return alternativeFor(ctx, understanding.topic);
      const view = await loadNovaToday(ctx.chatId, { now });
      const skip = [understanding.topic, view.status === "ready" ? view.recommendation?.topicName : null].filter((t): t is string => Boolean(t));
      return view.status === "ready"
        ? { reply: alternativeReply(view, skip), operation: { name: "show_alternative", ok: true } }
        : { reply: { text: textFor(ctx.language).finishSetup }, operation: { name: "show_alternative", ok: false } };
    }
    case "advise":      return advise(ctx, action.topic);
    case "ask_minutes": return askMinutes(action.choices);
    case "offer_setup": return offerSetup(ctx, action.setup);
    // A question about the subject matter: no product action, and the
    // Response Brain answers it.
    case "explain":     return null;
    case "acknowledge_report": return { reply: { text: textFor(ctx.language).selfReport }, operation: { name: "acknowledge_report", ok: true } };
    case "unsupported":        return { reply: { text: textFor(ctx.language).unsupported }, operation: { name: "unsupported", ok: true } };
    // Nothing is created: there is no reminder to create.
    case "reminder_unavailable": return { reply: { text: textFor(ctx.language).reminderUnavailable }, operation: { name: "reminder_unavailable", ok: true } };
    // Nothing is created: their words open a conversation in Build with
    // Nova, under their own account, where the proposal is shaped, shown and
    // approved. The same words the same day open the same one.
    case "offer_workspace": {
      const draftId = await openDraftFromChat(ctx.chatId, understanding.rawText, now, "telegram").catch(() => null);
      return {
        reply: { text: textFor(ctx.language).workspaceOffer, link: { label: "Open Build with Nova", path: draftId ? `/build?draft=${encodeURIComponent(draftId)}` : "/build" } },
        operation: { name: "offer_workspace", ok: true },
      };
    }
    // With a question still open, its buttons are the options: the prompt
    // stays as it is. Otherwise, the fixed choices.
    case "clarify":
      return prompt
        ? { reply: { text: textFor(ctx.language).clarifyOpen }, operation: { name: "clarify", ok: true } }
        : { reply: clarifyReply(await loadNovaSession(ctx.chatId, now)), operation: { name: "clarify", ok: true } };
    case "converse":           return null;
  }
}
