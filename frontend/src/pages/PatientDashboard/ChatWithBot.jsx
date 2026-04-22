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
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />

      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Patient Assistant</h1>
            <p className="text-slate-600 mt-1">Ask health-related questions and get informational guidance.</p>
          </div>

          <div className="mb-4 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 mt-0.5" />
            <p className="text-sm">
              This chatbot provides informational guidance only and is not emergency care or a diagnosis tool.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <MessageCircle className="w-5 h-5 text-indigo-600" />
                SwasthSetu Assistant
              </div>
              {session && (
                <button
                  onClick={handleClose}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Close Session
                </button>
              )}
            </div>

            <div className="h-[480px] overflow-y-auto p-5 space-y-4 bg-slate-50">
              {isLoading ? (
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center text-slate-500 py-16">No messages yet.</div>
              ) : (
                messages.map((msg) => {
                  const isPatient = msg.sender === 'patient';
                  return (
                    <div key={msg._id} className={`flex ${isPatient ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[75%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                          isPatient
                            ? 'bg-indigo-600 text-white rounded-br-md'
                            : 'bg-white text-slate-800 border border-slate-200 rounded-bl-md'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="p-4 border-t border-slate-200 bg-white">
              <div className="flex gap-3">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type your health question..."
                  className="flex-1 px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  disabled={!session || isSending}
                />
                <button
                  type="submit"
                  disabled={!canSend}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 text-white font-medium disabled:opacity-50"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <SendHorizontal className="w-4 h-4" />}
                  Send
                </button>
              </div>
              {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatWithBot;
