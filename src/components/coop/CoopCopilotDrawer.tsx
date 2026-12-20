import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/utils';
import { Button } from '../ui/button';
import { toast } from 'sonner';

export interface ProposedCopilotAction {
  id: string;
  actionType: string;
  summary: string;
  permissionNeeded: string;
  permitted: boolean;
  beforeValue: string;
  afterValue: string;
  targetCount?: number;
  [key: string]: unknown;
}

interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  proposedActions?: ProposedCopilotAction[];
  applied?: boolean;
  discarded?: boolean;
}

interface CoopCopilotDrawerProps {
  lang: 'ne' | 'en';
  cooperativeSlug?: string;
  onApplied: (affectedAreas: string[]) => Promise<void> | void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function CoopCopilotDrawer({ lang, cooperativeSlug, onApplied }: CoopCopilotDrawerProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [planning, setPlanning] = useState(false);
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [selectedIdsByMsg, setSelectedIdsByMsg] = useState<Record<string, Record<string, boolean>>>({});
  const [messages, setMessages] = useState<CopilotMessage[]>([]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const SpeechRec =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as
          | (new () => SpeechRecognitionInstance)
          | undefined
      : undefined;

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const quickPrompts =
    lang === 'ne'
      ? [
          'आजको बिक्री, बाँकी अर्डर र कम स्टक के छ?',
          'सबै सक्रिय उत्पादनमा १०% छुट लगाउनुहोस्',
          'रु. २००० माथि निःशुल्क डेलिभरी सेट गर्नुहोस्',
          'पसल सूचना: दशैं विशेष ताजा उत्पादन उपलब्ध छ',
        ]
      : [
          'How are today sales, pending orders, and low stock?',
          'Apply 10% discount on all active products',
          'Set free delivery threshold to NPR 2000',
          'Set store notice: Fresh seasonal harvest available now',
        ];

  const handleToggleVoice = () => {
    if (!SpeechRec) {
      toast.error(
        lang === 'ne'
          ? 'यो ब्राउजरमा भ्वाइस इनपुट उपलब्ध छैन।'
          : 'Voice input is not supported in this browser.'
      );
      return;
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang === 'ne' ? 'ne-NP' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript.trim()) {
          setInput((prev) => (prev ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()));
        }
      };
      rec.onerror = () => {
        setListening(false);
        toast.error(lang === 'ne' ? 'आवाज सुन्न सकिएन।' : 'Voice recognition failed.');
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const sendPrompt = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (text.length < 2 || planning) return;

    const userMsg: CopilotMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
    };

    const nextHistory = [...messages, userMsg].slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput('');
    setPlanning(true);

    const res = await apiFetch<{
      reply: string;
      proposedActions: ProposedCopilotAction[];
      model: string;
    }>('/api/coop-dashboard/copilot/plan', {
      method: 'POST',
      body: JSON.stringify({
        message: text,
        history: nextHistory.slice(0, -1),
        language: lang,
      }),
    });

    setPlanning(false);

    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text:
            res.error ||
            (lang === 'ne'
              ? 'कोपाइलट प्रतिक्रिया प्राप्त गर्न सकिएन।'
              : 'Unable to reach Store Copilot right now.'),
        },
      ]);
      return;
    }

    const msgId = `a_${Date.now()}`;
    const actions = res.data.proposedActions || [];
    if (actions.length > 0) {
      const initialSelection: Record<string, boolean> = {};
      for (const act of actions) {
        initialSelection[act.id] = act.permitted;
      }
      setSelectedIdsByMsg((prev) => ({ ...prev, [msgId]: initialSelection }));
    }

    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        role: 'assistant',
        text: res.data.reply,
        proposedActions: actions,
      },
    ]);
  };

  const handleConfirmApply = async (msg: CopilotMessage) => {
    const selMap = selectedIdsByMsg[msg.id] || {};
    const toApply = (msg.proposedActions || []).filter((a) => selMap[a.id] && a.permitted);
    if (toApply.length === 0) {
      toast.error(
        lang === 'ne'
          ? 'कार्यान्वयन गर्न कम्तीमा एउटा अनुमति प्राप्त कार्य चयन गर्नुहोस्।'
          : 'Select at least one permitted action to apply.'
      );
      return;
    }

    setApplyingMsgId(msg.id);
    const res = await apiFetch<{
      ok: boolean;
      results: Array<{ ok: boolean; message: string }>;
      affectedAreas: string[];
      smsSentCount: number;
    }>('/api/coop-dashboard/copilot/execute', {
      method: 'POST',
      body: JSON.stringify({ actions: toApply }),
    });
    setApplyingMsgId(null);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'कार्य लागू गर्न असफल।' : 'Failed to apply actions.'));
      return;
    }

    const succeeded = (res.data.results || []).filter((r) => r.ok).length;
    const failed = (res.data.results || []).filter((r) => !r.ok);

    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, applied: true } : m))
    );

    if (succeeded > 0) {
      const smsNote =
        res.data.smsSentCount > 0
          ? lang === 'ne'
            ? ` (${res.data.smsSentCount} SMS पठाइयो)`
            : ` (${res.data.smsSentCount} SMS sent)`
          : '';
      toast.success(
        lang === 'ne'
          ? `${succeeded} वटा परिवर्तन सुरक्षित गरियो${smsNote}।`
          : `Applied ${succeeded} change(s) successfully${smsNote}.`
      );
      await onApplied(res.data.affectedAreas || []);
    }

    if (failed.length > 0) {
      toast.error(failed.map((f) => f.message).join(' · '));
    }
  };

  const handleDiscardActions = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, discarded: true } : m))
    );
  };

  return (
    <>
      {/* Floating Copilot Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#0C2E22] hover:bg-[#144433] text-white text-xs sm:text-sm font-semibold shadow-lg border border-white/15 cursor-pointer transition-transform active:scale-95"
      >
        <Sparkles className="w-4 h-4 text-amber-300" />
        <span>{lang === 'ne' ? 'AI पसल कोपाइलट' : 'AI Store Copilot'}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg bg-white h-full flex flex-col border-l border-[#D2DFD7]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#D2DFD7] flex items-center justify-between gap-3 bg-[#F4F7F5]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#0F6B46] text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm text-[#0C2A1E] truncate">
                    {lang === 'ne' ? 'पसल AI कोपाइलट' : 'Organization Store Copilot'}
                  </h2>
                  <p className="text-xs text-[#284035] truncate">
                    {cooperativeSlug ? `${cooperativeSlug} · ` : ''}
                    {lang === 'ne'
                      ? 'नेपाली / Romanized / English आदेश (पहिले पूर्वावलोकन)'
                      : 'Nepali / Romanized / English (Preview before Apply)'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setSelectedIdsByMsg({});
                    }}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#496257] hover:bg-[#E8EFEA] hover:text-[#0C2A1E] cursor-pointer"
                    title={lang === 'ne' ? 'च्याट खाली गर्नुहोस्' : 'Clear chat'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#284035] hover:bg-[#E8EFEA] cursor-pointer"
                  aria-label="Close Copilot"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Conversation */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="space-y-4 py-4">
                  <div className="p-4 rounded-xl bg-[#F4F7F5] border border-[#D2DFD7] space-y-2 text-xs text-[#2C4339]">
                    <p className="font-semibold text-[#0C2A1E]">
                      {lang === 'ne'
                        ? 'कोपाइलटबाट के के गर्न सकिन्छ?'
                        : 'What can Store Copilot do?'}
                    </p>
                    <ul className="space-y-1 list-disc pl-4">
                      <li>
                        {lang === 'ne'
                          ? 'उत्पादन मूल्य र प्रतिशत छुट अपडेट (एकल वा सबै उत्पादनमा)'
                          : 'Update product prices or apply bulk % discounts'}
                      </li>
                      <li>
                        {lang === 'ne'
                          ? 'स्टक संख्या थपघट, कम स्टक सीमा र प्रकाशन स्थिति परिवर्तन'
                          : 'Adjust stock, low-stock threshold, or product publish status'}
                      </li>
                      <li>
                        {lang === 'ne'
                          ? 'अर्डर स्थिति परिवर्तन (+ स्वचालित Akash SMS) र भुक्तानी प्रमाणीकरण'
                          : 'Update order status (+ auto Akash SMS) & verify payments'}
                      </li>
                      <li>
                        {lang === 'ne'
                          ? 'नयाँ कूपन सिर्जना, डेलिभरी शुल्क र पसल सूचना अपडेट'
                          : 'Create coupons, update delivery thresholds, or edit store notice'}
                      </li>
                    </ul>
                    <p className="text-xs text-[#0F6B46] font-medium pt-1">
                      {lang === 'ne'
                        ? 'सुरक्षा: तपाईंले "पुष्टि र लागू गर्नुहोस्" नथिचेसम्म कुनै डाटा परिवर्तन हुँदैन।'
                        : 'Safety: Nothing changes until you review and click Confirm & Apply.'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#496257]">
                      {lang === 'ne' ? 'छिटो आदेश उदाहरण:' : 'Try quick commands:'}
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {quickPrompts.map((qp) => (
                        <button
                          key={qp}
                          type="button"
                          onClick={() => sendPrompt(qp)}
                          className="text-left text-xs px-3 py-2 rounded-lg border border-[#D2DFD7] bg-white hover:bg-[#F4F7F5] text-[#0C2A1E] cursor-pointer transition-colors"
                        >
                          {qp}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const selMap = selectedIdsByMsg[msg.id] || {};
                  const actions = msg.proposedActions || [];
                  const hasPermittedSelected = actions.some((a) => selMap[a.id] && a.permitted);

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-line ${
                          msg.role === 'user'
                            ? 'bg-[#0C2E22] text-white'
                            : 'bg-[#F4F7F5] border border-[#D2DFD7] text-[#0C2A1E]'
                        }`}
                      >
                        {msg.text}
                      </div>

                      {actions.length > 0 && (
                        <div className="w-full mt-2 bg-white border border-[#D2DFD7] rounded-xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#0C2A1E]">
                            <span>
                              {lang === 'ne'
                                ? `प्रस्तावित परिवर्तन पूर्वावलोकन (${actions.length})`
                                : `Proposed Changes Preview (${actions.length})`}
                            </span>
                            {msg.applied && (
                              <span className="text-[#0F6B46] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {lang === 'ne' ? 'लागू भयो' : 'Applied'}
                              </span>
                            )}
                            {msg.discarded && (
                              <span className="text-[#496257]">
                                {lang === 'ne' ? 'रद्द गरियो' : 'Discarded'}
                              </span>
                            )}
                          </div>

                          <div className="space-y-2">
                            {actions.map((act) => {
                              const checked = Boolean(selMap[act.id]);
                              const disabled = Boolean(msg.applied || msg.discarded || !act.permitted);
                              return (
                                <label
                                  key={act.id}
                                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs ${
                                    !act.permitted
                                      ? 'border-red-200 bg-red-50/50'
                                      : checked
                                      ? 'border-[#0C2A1E]/30 bg-[#F4F7F5]'
                                      : 'border-[#D2DFD7] bg-white'
                                  } ${disabled ? 'opacity-80' : 'cursor-pointer'}`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={disabled}
                                    checked={checked && act.permitted}
                                    onChange={(e) => {
                                      const nextVal = e.target.checked;
                                      setSelectedIdsByMsg((prev) => ({
                                        ...prev,
                                        [msg.id]: {
                                          ...(prev[msg.id] || {}),
                                          [act.id]: nextVal,
                                        },
                                      }));
                                    }}
                                    className="mt-0.5 rounded border-[#B6C8BE]"
                                  />
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <p className="font-semibold text-[#0C2A1E]">{act.summary}</p>
                                    {(act.beforeValue || act.afterValue) && (
                                      <p className="text-xs text-[#284035] tabular-nums">
                                        {act.beforeValue} →{' '}
                                        <span className="font-semibold text-[#0F6B46]">{act.afterValue}</span>
                                      </p>
                                    )}
                                    {!act.permitted && (
                                      <p className="text-xs text-[#B91C1C] inline-flex items-center gap-1">
                                        <ShieldAlert className="w-3 h-3 shrink-0" />
                                        {lang === 'ne'
                                          ? `अधिकार छैन (${act.permissionNeeded})`
                                          : `Missing permission (${act.permissionNeeded})`}
                                      </p>
                                    )}
                                  </div>
                                </label>
                              );
                            })}
                          </div>

                          {!msg.applied && !msg.discarded && (
                            <div className="flex items-center gap-2 pt-1">
                              <Button
                                type="button"
                                size="sm"
                                disabled={!hasPermittedSelected || applyingMsgId === msg.id}
                                onClick={() => handleConfirmApply(msg)}
                                className="flex-1"
                              >
                                {applyingMsgId === msg.id && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                )}
                                {lang === 'ne' ? 'पुष्टि गरी लागू गर्नुहोस्' : 'Confirm & Apply'}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={applyingMsgId === msg.id}
                                onClick={() => handleDiscardActions(msg.id)}
                              >
                                {lang === 'ne' ? 'रद्द' : 'Discard'}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {planning && (
                <div className="flex items-center gap-2 text-xs text-[#284035] px-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6B46]" />
                  <span>{lang === 'ne' ? 'पसल डाटा विश्लेषण हुँदैछ...' : 'Analyzing store data...'}</span>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrompt();
              }}
              className="p-3.5 border-t border-[#D2DFD7] bg-[#F4F7F5] flex items-center gap-2"
            >
              <button
                type="button"
                onClick={handleToggleVoice}
                title={lang === 'ne' ? 'बोलेर आदेश दिनुहोस्' : 'Voice Command'}
                className={`h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  listening
                    ? 'bg-[#0F6B46] border-[#0F6B46] text-white'
                    : 'bg-white border-[#D2DFD7] text-[#284035] hover:text-[#0C2A1E]'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={800}
                placeholder={
                  lang === 'ne'
                    ? 'जस्तै: "Sabai ma 10% chhut deu" वा "मह ५०० गर"...'
                    : 'e.g. "10% off honey" or "mark order confirmed"...'
                }
                className="flex-1 h-10 px-3 rounded-lg border border-[#D2DFD7] bg-white text-xs sm:text-sm text-[#0C2A1E] focus:outline-none focus:border-[#0C2A1E]"
              />
              <Button type="submit" size="icon" disabled={planning || input.trim().length < 2}>
                <Send className="w-4 h-4" />
              </Button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
