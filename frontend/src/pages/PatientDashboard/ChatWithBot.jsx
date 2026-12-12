import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Loader2, MessageCircle, SendHorizontal, ShieldAlert } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  addChatMessages,
  setChatError,
  setChatLoading,
  setChatMessages,
  setChatSending,
  setChatSession,
} from '../../store/slices/chatSlice';
import {
  closeChatSession,
  getChatHistory,
  sendChatMessage,
  startChatSession,
} from '../../services/chat.service';

const ChatWithBot = () => {
  const dispatch = useDispatch();
  const { session, messages, isLoading, isSending, error } = useSelector((state) => state.chat);
  const [input, setInput] = useState('');

  const canSend = useMemo(() => !!input.trim() && !!session && !isSending, [input, session, isSending]);

  useEffect(() => {
    const boot = async () => {
      dispatch(setChatLoading(true));
      dispatch(setChatError(''));

      try {
        const { session: activeSession } = await startChatSession();
        dispatch(setChatSession(activeSession));

        const { messages: history } = await getChatHistory(activeSession._id);
        dispatch(setChatMessages(history));
      } catch (err) {
        dispatch(setChatError(err.response?.data?.message || 'Failed to initialize chat.'));
      } finally {
        dispatch(setChatLoading(false));
      }
    };

    boot();
  }, [dispatch]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!canSend) return;

    dispatch(setChatSending(true));
    dispatch(setChatError(''));

    try {
      const payload = await sendChatMessage(session._id, input.trim());
      dispatch(addChatMessages([payload.patientMessage, payload.assistantMessage]));
      setInput('');
    } catch (err) {
      dispatch(setChatError(err.response?.data?.message || 'Could not send message.'));
    } finally {
      dispatch(setChatSending(false));
    }
  };

  const handleClose = async () => {
    if (!session) return;

    dispatch(setChatError(''));
    try {
      await closeChatSession(session._id);
      dispatch(setChatSession(null));
    } catch (err) {
      dispatch(setChatError(err.response?.data?.message || 'Unable to close chat.'));
    }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-[calc(100dvh-var(--oeja-nav-h,64px))] bg-[#f3f8ff]">
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-4xl mx-auto">
            <div className="mb-6">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                Patient <span className="text-3xl font-bold text-[#07112e]" >Assistant</span>
              </h1>
              <p className="mt-1.5 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Ask health-related questions and get informational guidance.
              </p>
            </div>

            <div
              className="mb-4 p-4 rounded-xl border flex items-start gap-3"
              style={{ background: '#fdf3e0', borderColor: 'rgba(180,131,31,0.3)', color: '#9a6c14' }}
            >
              <ShieldAlert className="w-5 h-5 mt-0.5" />
              <p className="text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                This chatbot provides informational guidance only and is not emergency care or a diagnosis tool.
              </p>
            </div>

            <div
              className="bg-white/86 backdrop-blur border rounded-2xl overflow-hidden"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
            >
              <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: '#e9eefb' }}>
                <div className="flex items-center gap-2 font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                  <MessageCircle className="w-5 h-5" style={{ color: '#0047ab' }} />
                  OejaSwasthSetu Assistant
                </div>
                {session && (
                  <button
                    onClick={handleClose}
                    className="text-sm font-medium text-slate-500 hover:text-[#07112e] transition-colors"
                    style={{ fontFamily: "'DM Sans', sans-serif" }}
                  >
                    Close Session
                  </button>
                )}
              </div>

              <div className="h-[52vh] min-h-[300px] max-h-[500px] overflow-y-auto p-3.5 sm:p-5 space-y-4" style={{ background: '#f8fafd' }}>
                {isLoading ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#0047ab' }} />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center text-slate-500 py-16">No messages yet.</div>
                ) : (
                  messages.map((msg) => {
                    const isPatient = msg.sender === 'patient';
                    return (
                      <div key={msg._id} className={`flex ${isPatient ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className="max-w-[75%] px-4 py-3 rounded-2xl text-sm leading-relaxed"
                          style={
                            isPatient
                              ? { background: '#0047ab', color: '#fff', borderBottomRightRadius: '6px' }
                              : { background: '#fff', color: '#07112e', border: '1px solid #cfe0f3', borderBottomLeftRadius: '6px' }
                          }
                        >
                          {msg.content}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSend} className="p-3 sm:p-4 border-t bg-white" style={{ borderColor: '#e9eefb' }}>
                <div className="flex gap-2 sm:gap-3">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type your health question..."
                    className="flex-1 min-w-0 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl outline-none border text-sm"
                    style={{ borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
                    onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                    onBlur={(e) => (e.target.style.boxShadow = 'none')}
                    disabled={!session || isSending}
                  />
                  <button
                    type="submit"
                    disabled={!canSend}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl font-medium transition-colors disabled:cursor-not-allowed"
                    style={{
                      background: canSend ? '#0047ab' : '#a9c8ef',
                      color: '#fff',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                    onMouseEnter={(e) => canSend && (e.currentTarget.style.background = '#003a8c')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = canSend ? '#0047ab' : '#a9c8ef')}
                  >
                    {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <SendHorizontal className="w-4 h-4" />}
                    Send
                  </button>
                </div>
                {error && <p className="mt-3 text-sm font-medium" style={{ color: '#e11d48' }}>{error}</p>}
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatWithBot;