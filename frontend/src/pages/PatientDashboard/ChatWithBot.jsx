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
    <div className="flex min-h-screen" style={{ background: '#eef3fb' }}>
      <Sidebar />

      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6">
            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
              Patient <span className="text-3xl font-bold text-[#07112e]" >Assistant</span>
            </h1>
            <p className="mt-1.5 text-[#3d5070] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              Ask health-related questions and get informational guidance.
            </p>
          </div>

          <div
            className="mb-4 p-4 rounded-xl border flex items-start gap-3"
            style={{ background: 'rgba(235, 193, 108, 0.25)', borderColor: 'rgba(180, 130, 31, 0.36)', color: '#cd8c15' }}
          >
            <ShieldAlert className="w-5 h-5 mt-0.5" />
            <p className="text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              This chatbot provides informational guidance only and is not emergency care or a diagnosis tool.
            </p>
          </div>

          <div className="bg-white border rounded-2xl shadow-sm overflow-hidden" style={{ borderColor: '#dce8f5' }}>
            <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: '#eef3f8' }}>
              <div className="flex items-center gap-2 font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                <MessageCircle className="w-5 h-5" style={{ color: '#0047ab' }} />
                SwasthSetu Assistant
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

            <div className="h-[480px] overflow-y-auto p-5 space-y-4" style={{ background: '#f8fafd' }}>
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
                            : { background: '#fff', color: '#07112e', border: '1px solid #dce8f5', borderBottomLeftRadius: '6px' }
                        }
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="p-4 border-t bg-white" style={{ borderColor: '#eef3f8' }}>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type your health question..."
                  className="flex-1 px-4 py-3 rounded-xl outline-none border"
                  style={{ borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                  onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                  onBlur={(e) => (e.target.style.boxShadow = 'none')}
                  disabled={!session || isSending}
                />
                <button
                  type="submit"
                  disabled={!canSend}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl font-medium disabled:opacity-50 transition-colors"
                  style={{ background: '#0454c5', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                  onMouseEnter={(e) => !e.currentTarget.disabled && (e.currentTarget.style.background = '#0353c3')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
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
  );
};

export default ChatWithBot;