import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  Store,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { formatDateBS, formatNPR, toNepaliDigits } from '../../lib/bs-date';
import { useB2BRealtime } from '../../lib/b2b-realtime';
import { Button } from '../ui/button';
import { SafeImage } from '../SafeImage';
import { toast } from 'sonner';

export interface B2BConversation {
  id: string;
  buyer_user_id: string;
  cooperative_id: string;
  subject: string;
  last_message_preview: string | null;
  last_message_at: string;
  buyer_unread_count: number;
  seller_unread_count: number;
  cooperative?: {
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    district?: string;
    contact_phone?: string;
    whatsapp_number?: string;
    logo_url?: string | null;
  } | null;
  buyer?: {
    id: string;
    full_name: string;
    full_name_ne?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  product?: {
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    price_npr: number;
    unit_label_ne: string;
    unit_label_en: string;
  } | null;
}

export interface B2BMessage {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  sender_side: 'buyer' | 'seller';
  message_type: 'text' | 'image' | 'document' | 'product_card';
  message_text: string;
  attachment_name?: string | null;
  attachment_mime?: string | null;
  attachment_size_bytes?: number | null;
  attachment_signed_url?: string | null;
  created_at: string;
  sender?: { id: string; full_name: string; full_name_ne?: string | null } | null;
  linked_product?: {
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    price_npr: number;
    unit_label_ne: string;
    unit_label_en: string;
  } | null;
}

interface B2BChatPanelProps {
  scope: 'buyer' | 'seller';
  initialConversationId?: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function B2BChatPanel({ scope, initialConversationId }: B2BChatPanelProps) {
  const { lang, user, navigate } = useApp();
  const [conversations, setConversations] = useState<B2BConversation[]>([]);
  const [activeId, setActiveId] = useState<string>(initialConversationId || '');
  const [messages, setMessages] = useState<B2BMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingFile, setPendingFile] = useState<{
    name: string;
    base64: string;
    isImage: boolean;
    size: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    const res = await apiFetch<{ conversations: B2BConversation[] }>(`/api/b2b/conversations?scope=${scope}`);
    if (res.ok) {
      const list = res.data.conversations || [];
      setConversations(list);
      setActiveId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        if (initialConversationId && list.some((c) => c.id === initialConversationId)) return initialConversationId;
        return list[0]?.id || '';
      });
    }
    setLoadingList(false);
  }, [scope, initialConversationId]);

  const loadMessages = useCallback(
    async (convId: string, silent = false) => {
      if (!convId) {
        setMessages([]);
        return;
      }
      if (!silent) setLoadingMsgs(true);
      const res = await apiFetch<{ messages: B2BMessage[] }>(`/api/b2b/conversations/${convId}/messages?scope=${scope}`);
      if (res.ok) {
        setMessages(res.data.messages || []);
      }
      if (!silent) setLoadingMsgs(false);
    },
    [scope]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (activeId) {
      loadMessages(activeId);
    } else {
      setMessages([]);
    }
  }, [activeId, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

  const rooms = [
    user?.id ? `user:${user.id}` : '',
    user?.cooperative_id ? `coop:${user.cooperative_id}` : '',
    activeId ? `conversation:${activeId}` : '',
  ].filter(Boolean);

  useB2BRealtime({
    enabled: Boolean(user),
    rooms,
    pollMs: 5000,
    onEvent: (msg) => {
      if (msg.event === 'chat:message') {
        loadConversations();
        if (activeId) {
          loadMessages(activeId, true);
        }
      }
    },
    onFallbackTick: () => {
      loadConversations();
      if (activeId) loadMessages(activeId, true);
    },
  });

  const handleFileSelect = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error(lang === 'ne' ? 'फाइल ५ MB भन्दा सानो हुनुपर्छ।' : 'Attachment must be under 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile({
        name: file.name,
        base64: String(reader.result || ''),
        isImage: file.type.startsWith('image/'),
        size: file.size,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || sending) return;
    const cleanText = text.trim();
    if (!cleanText && !pendingFile) return;

    setSending(true);
    const res = await apiFetch<{ message: B2BMessage }>(`/api/b2b/conversations/${activeId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messageText: cleanText,
        senderSide: scope,
        ...(pendingFile
          ? {
              attachmentBase64: pendingFile.base64,
              attachmentName: pendingFile.name,
            }
          : {}),
      }),
    });
    setSending(false);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'सन्देश पठाउन सकिएन।' : 'Failed to send message.'));
      return;
    }

    setText('');
    setPendingFile(null);
    if (res.data.message) {
      setMessages((prev) => [...prev, res.data.message]);
    }
    loadConversations();
  };

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  return (
    <div className="bg-white border border-[#D2DFD7] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
      {/* Left: Conversation List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#D2DFD7] bg-[#F4F7F5] flex flex-col">
        <div className="px-4 py-3 border-b border-[#D2DFD7] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0C2A1E]">
            {lang === 'ne' ? '१:१ प्रत्यक्ष संवाद (Chat)' : '1:1 Direct Inquiries'}
          </h3>
          <span className="text-xs text-[#496257] tabular-nums">
            {lang === 'ne' ? toNepaliDigits(conversations.length) : conversations.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#D2DFD7] max-h-[280px] lg:max-h-[520px]">
          {loadingList ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-lg bg-[#D2DFD7]/60 animate-pulse" />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center space-y-2 text-xs text-[#284035]">
              <MessageSquare className="w-7 h-7 mx-auto opacity-40" />
              <p>
                {lang === 'ne'
                  ? 'अहिलेसम्म कुनै १:१ संवाद सुरु भएको छैन।'
                  : 'No 1:1 conversations started yet.'}
              </p>
              <p className="text-xs text-[#496257]">
                {lang === 'ne'
                  ? 'बजार वा पसल पेजबाट "१:१ प्रत्यक्ष संवाद" छानी कुराकानी सुरु गर्न सक्नुहुन्छ।'
                  : 'Start a conversation from any product or organization storefront page.'}
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const unread = scope === 'seller' ? conv.seller_unread_count : conv.buyer_unread_count;
              const counterparty =
                scope === 'seller'
                  ? conv.buyer?.full_name_ne || conv.buyer?.full_name || (lang === 'ne' ? 'क्रेता' : 'Buyer')
                  : lang === 'ne'
                  ? conv.cooperative?.name_ne || conv.cooperative?.name_en || ''
                  : conv.cooperative?.name_en || conv.cooperative?.name_ne || '';

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                    activeId === conv.id ? 'bg-white' : 'hover:bg-white/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0C2A1E] truncate">{counterparty}</p>
                    {unread > 0 && (
                      <span className="text-xs font-bold text-[#0F6B46] tabular-nums shrink-0">
                        {lang === 'ne' ? `${toNepaliDigits(unread)} नयाँ` : `${unread} new`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-[#284035] truncate mt-0.5">{conv.subject}</p>
                  {conv.last_message_preview && (
                    <p className="text-xs text-[#496257] truncate mt-0.5">{conv.last_message_preview}</p>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Active Thread */}
      <div className="lg:col-span-8 flex flex-col bg-white">
        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-sm text-[#284035]">
            <MessageSquare className="w-8 h-8 opacity-40" />
            <p>{lang === 'ne' ? 'कुराकानी हेर्न बायाँतर्फको संवाद छान्नुहोस्।' : 'Select a conversation thread to view messages.'}</p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="px-4 py-3 border-b border-[#D2DFD7] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {scope === 'buyer' && activeConv.cooperative?.logo_url ? (
                  <SafeImage
                    src={activeConv.cooperative.logo_url}
                    alt={activeConv.cooperative.name_en}
                    variant="store"
                    compact
                    lang={lang}
                    className="w-9 h-9 rounded-lg border border-[#D2DFD7] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg border border-[#D2DFD7] bg-[#F4F7F5] flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4 text-[#0F6B46]" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0C2A1E] truncate">
                    {scope === 'seller'
                      ? activeConv.buyer?.full_name_ne || activeConv.buyer?.full_name
                      : lang === 'ne'
                      ? activeConv.cooperative?.name_ne
                      : activeConv.cooperative?.name_en}
                  </p>
                  <p className="text-xs text-[#284035] truncate">
                    {activeConv.subject}
                    {activeConv.cooperative?.district && scope === 'buyer' ? ` · ${activeConv.cooperative.district}` : ''}
                  </p>
                </div>
              </div>

              {activeConv.product?.slug && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/product/${activeConv.product!.slug}`)}
                >
                  {lang === 'ne' ? activeConv.product.name_ne : activeConv.product.name_en}
                </Button>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[400px]">
              {loadingMsgs ? (
                <div className="flex items-center justify-center py-12 text-xs text-[#284035] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{lang === 'ne' ? 'सन्देशहरू लोड हुँदैछन्...' : 'Loading messages...'}</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#496257]">
                  {lang === 'ne'
                    ? 'अहिलेसम्म सन्देश छैन। मूल्य, गुणस्तर वा डेलिभरी सम्बन्धी सन्देश पठाउनुहोस्।'
                    : 'No messages yet. Send a message, product inquiry, or document attachment.'}
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_side === scope;
                  return (
                    <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm space-y-2 ${
                          isMine ? 'bg-[#0C2E22] text-white' : 'bg-[#F4F7F5] border border-[#D2DFD7] text-[#0C2A1E]'
                        }`}
                      >
                        {m.linked_product && (
                          <button
                            type="button"
                            onClick={() => navigate(`/product/${m.linked_product!.slug}`)}
                            className={`w-full text-left p-2 rounded-lg border text-xs cursor-pointer ${
                              isMine
                                ? 'bg-white/10 border-white/20 text-white'
                                : 'bg-white border-[#D2DFD7] text-[#0C2A1E]'
                            }`}
                          >
                            <p className="font-semibold truncate">
                              {lang === 'ne' ? m.linked_product.name_ne : m.linked_product.name_en}
                            </p>
                            <p className="tabular-nums opacity-85">
                              {formatNPR(m.linked_product.price_npr, lang)} /{' '}
                              {lang === 'ne' ? m.linked_product.unit_label_ne : m.linked_product.unit_label_en}
                            </p>
                          </button>
                        )}

                        {m.attachment_signed_url && m.message_type === 'image' && (
                          <a
                            href={m.attachment_signed_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-lg overflow-hidden border border-black/10"
                          >
                            <img
                              src={m.attachment_signed_url}
                              alt={m.attachment_name || 'Attachment'}
                              className="max-h-56 w-auto object-contain bg-white"
                            />
                          </a>
                        )}

                        {m.attachment_signed_url && m.message_type === 'document' && (
                          <a
                            href={m.attachment_signed_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                              isMine
                                ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                                : 'border-[#D2DFD7] bg-white text-[#0C2A1E] hover:bg-[#E8EFEA]'
                            }`}
                          >
                            <FileText className="w-4 h-4 shrink-0" />
                            <span className="truncate max-w-[200px]">{m.attachment_name || 'Document'}</span>
                          </a>
                        )}

                        {m.message_text && <p className="whitespace-pre-line leading-relaxed">{m.message_text}</p>}
                      </div>
                      <span className="text-xs text-[#496257] mt-1 px-1">
                        {formatDateBS(m.created_at, lang)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="p-3 border-t border-[#D2DFD7] bg-[#F4F7F5] space-y-2">
              {pendingFile && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#D2DFD7] text-xs">
                  <span className="inline-flex items-center gap-1.5 truncate text-[#0C2A1E]">
                    {pendingFile.isImage ? (
                      <ImageIcon className="w-3.5 h-3.5 text-[#0F6B46] shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-[#0F6B46] shrink-0" />
                    )}
                    <span className="truncate">{pendingFile.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="text-[#496257] hover:text-[#DC2626] cursor-pointer"
                    aria-label="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title={lang === 'ne' ? 'फाइल वा फोटो संलग्न गर्नुहोस्' : 'Attach image or document'}
                  className="h-10 w-10 rounded-lg border border-[#D2DFD7] bg-white text-[#284035] hover:text-[#0C2A1E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={2000}
                  placeholder={
                    lang === 'ne'
                      ? 'सन्देश लेख्नुहोस् (दर, गुणस्तर, डेलिभरी सर्त)...'
                      : 'Write a message (rate, quality, delivery terms)...'
                  }
                  className="flex-1 h-10 px-3 rounded-lg border border-[#D2DFD7] bg-white text-xs sm:text-sm text-[#0C2A1E] focus:outline-none focus:border-[#0C2A1E]"
                />
                <Button type="submit" disabled={sending || (!text.trim() && !pendingFile)}>
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
