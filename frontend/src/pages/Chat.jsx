import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  Send, 
  Sparkles, 
  User, 
  HelpCircle, 
  FileText, 
  ExternalLink,
  Loader2,
  Trash2,
  RefreshCw
} from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const Chat = () => {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hello! I am your LifeHub AI Assistant. I can read your digital vault documents to answer questions. Ask me about renewals, payments, policy numbers, or specific folders!",
      sources: []
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  
  const chatEndRef = useRef(null);

  // Load chat history on mount
  useEffect(() => {
    const fetchChatHistory = async () => {
      try {
        const res = await axios.get('/api/chat/session');
        if (res.data.success && res.data.messages.length > 0) {
          setMessages([
            {
              role: 'assistant',
              content: "Hello! I am your LifeHub AI Assistant. I can read your digital vault documents to answer questions. Ask me about renewals, payments, policy numbers, or specific folders!",
              sources: []
            },
            ...res.data.messages
          ]);
        }
      } catch (err) {
        console.error('Error loading chat history:', err.message);
      } finally {
        setLoadingHistory(false);
      }
    };
    fetchChatHistory();
  }, []);

  // Clear chat history
  const handleClearHistory = async () => {
    if (!window.confirm("Are you sure you want to clear this chat history?")) return;
    try {
      const res = await axios.delete('/api/chat/session');
      if (res.data.success) {
        setMessages([
          {
            role: 'assistant',
            content: "Hello! I am your LifeHub AI Assistant. I can read your digital vault documents to answer questions. Ask me about renewals, payments, policy numbers, or specific folders!",
            sources: []
          }
        ]);
      }
    } catch (err) {
      console.error('Error clearing chat history:', err.message);
    }
  };

  // Auto-scroll to bottom of conversation
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (textToSend) => {
    const msgText = textToSend || input;
    if (!msgText.trim()) return;

    if (!textToSend) setInput('');

    // Append user message
    const newMessages = [...messages, { role: 'user', content: msgText }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await axios.post('/api/chat', {
        message: msgText
      });

      if (res.data.success) {
        setMessages(prev => [
          ...prev, 
          { 
            role: 'assistant', 
            content: res.data.reply,
            sources: res.data.sources || [],
            redactionSummary: res.data.redactionSummary || null
          }
        ]);
      }
    } catch (err) {
      console.error('Chat error:', err.message);
      setMessages(prev => [
        ...prev, 
        { 
          role: 'assistant', 
          content: "Sorry, I ran into an error connecting to the AI helper. Please make sure the backend is active.",
          sources: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    "Which documents expire this year?",
    "When is my passport expiring?",
    "Summarize my insurance policies.",
    "Show all my loans."
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[450px]">
      
      {/* Title */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-3xl font-display font-extrabold text-white tracking-tight flex items-center space-x-2">
            <Sparkles className="h-7 w-7 text-indigo-400" />
            <span>AI Knowledge Assistant</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Query details, deadlines, and parameters across your entire vault.
          </p>
        </div>
        {messages.length > 1 && (
          <Button 
            variant="secondary" 
            size="sm"
            icon={Trash2}
            onClick={handleClearHistory}
            className="border-slate-800 hover:bg-rose-600 hover:text-white"
          >
            Clear History
          </Button>
        )}
      </div>

      {/* Main chat window container */}
      <Card className="flex-1 border-slate-800 flex flex-col p-0 overflow-hidden relative">
        
        {/* Messages Logger */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-thin">
          {messages.map((msg, index) => {
            const isAssistant = msg.role === 'assistant';
            return (
              <div 
                key={index} 
                className={`flex space-x-4 max-w-3xl ${isAssistant ? 'mr-auto' : 'ml-auto flex-row-reverse space-x-reverse'}`}
              >
                {/* Avatar Icon */}
                <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 shadow-md
                  ${isAssistant 
                    ? 'bg-[var(--forest)] text-[#f4f1e9]' 
                    : 'bg-slate-800 text-indigo-400 border border-slate-700'
                  }
                `}>
                  {isAssistant ? <Sparkles className="h-4.5 w-4.5" /> : <User className="h-4.5 w-4.5" />}
                </div>

                {/* Dialog Bubble */}
                <div className="space-y-2">
                  <div className={`p-4 rounded-2xl text-sm leading-relaxed font-sans
                    ${isAssistant 
                      ? 'bg-slate-900 border border-slate-850 text-slate-200 shadow-sm' 
                      : 'bg-indigo-600 text-white'
                    }
                  `}>
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>

                  {isAssistant && msg.redactionSummary?.totalRedacted > 0 && (
                    <div className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#eef5f1] border border-[var(--forest)]/25 text-[10px] font-semibold text-[var(--forest)]">
                      Privacy Firewall: {msg.redactionSummary.totalRedacted} sensitive identifier(s) masked before AI
                    </div>
                  )}

                  {/* Sources citations (Admin/User Vault references) */}
                  {isAssistant && msg.sources && msg.sources.length > 0 && (
                    <div className="pl-1 space-y-1.5">
                      <p className="text-[9px] uppercase font-semibold text-slate-500 tracking-wider">Source Documents:</p>
                      <div className="flex flex-wrap gap-2">
                        {msg.sources.map((src) => (
                          <div 
                            key={src.id}
                            onClick={() => navigate(`/documents/${src.id}`)}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-950/60 border border-slate-850 hover:border-indigo-500/30 text-[10px] text-slate-400 hover:text-indigo-400 cursor-pointer transition-all"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            <span className="font-medium truncate max-w-[110px]">{src.name}</span>
                            <ExternalLink className="h-2 w-2 shrink-0" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Loader */}
          {loading && (
            <div className="flex space-x-4 max-w-3xl mr-auto">
              <div className="h-9 w-9 rounded-xl bg-slate-900 border border-slate-850 flex items-center justify-center shrink-0 text-indigo-400">
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-850 text-slate-400 text-xs italic font-display flex items-center space-x-2">
                <span>RAG pipeline searching files...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Suggested prompts row */}
        {messages.length === 1 && (
          <div className="px-6 py-3 border-t border-slate-850 bg-slate-900/10">
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider mb-2 flex items-center">
              <HelpCircle className="h-3.5 w-3.5 mr-1 text-slate-500" /> Suggested Prompts
            </p>
            <div className="flex flex-wrap gap-2">
              {samplePrompts.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => handleSend(prompt)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-850 hover:border-indigo-500/25 hover:text-indigo-400 text-[11px] text-slate-400 text-left transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input box */}
        <div className="p-4 border-t border-slate-850 bg-slate-950/40">
          <form 
            onSubmit={(e) => { e.preventDefault(); handleSend(); }}
            className="flex items-center space-x-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              className="flex-1 px-4 py-3 bg-slate-900 border border-slate-850 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500/60"
              placeholder="Ask a question about your documents (e.g. 'Show insurance provider')..."
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!input.trim() || loading}
              icon={Send}
              className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0 active:scale-95"
            />
          </form>
        </div>

      </Card>
    </div>
  );
};

export default Chat;
