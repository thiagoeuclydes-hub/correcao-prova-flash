import { useEffect, useState } from 'react';
import { AlertCircle, Lock, ScanLine, User } from 'lucide-react';

interface LoginScreenProps {
  initialNotice?: string | null;
  onAuthenticated: (token: string, username: string) => void;
}

type AuthMode = 'loading' | 'unclaimed' | 'login' | 'error';

export function LoginScreen({ initialNotice, onAuthenticated }: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>('loading');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialNotice || null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as { mode?: string };
      })
      .then((data) => {
        if (!active) return;
        setMode(data.mode === 'unclaimed' ? 'unclaimed' : 'login');
      })
      .catch(() => {
        if (!active) return;
        setMode('error');
        setErrorMsg(
          'Não foi possível consultar o servidor de acesso. Verifique se o deploy na Vercel concluiu e se as variáveis ADMIN_USERNAME e ADMIN_PASSWORD foram configuradas.'
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const endpoint = mode === 'unclaimed' ? '/api/auth/setup' : '/api/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json()) as { token?: string; username?: string; error?: string })
        : {};

      if (!res.ok || !data.token) {
        if (res.status === 400 && mode === 'login' && data.error?.includes('primeiro acesso')) {
          setMode('unclaimed');
        } else if (res.status === 403 && mode === 'unclaimed') {
          setMode('login');
        }
        setErrorMsg(
          data.error ||
            `Erro ${res.status} ao entrar. Na Vercel, confirme ADMIN_USERNAME, ADMIN_PASSWORD e SESSION_SECRET nas Environment Variables.`
        );
        return;
      }

      onAuthenticated(data.token, data.username || username.trim());
    } catch {
      setErrorMsg('Falha de conexão com o servidor. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center mx-auto">
            <ScanLine className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Correção &amp; Prova Flash
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {mode === 'unclaimed'
              ? 'Primeiro acesso: defina o usuário e a senha do professor'
              : 'Entre com seu usuário e senha para acessar suas provas'}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {mode === 'loading' ? (
          <div className="py-8 text-center text-xs text-slate-500">Verificando acesso...</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Usuário
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Seu usuário"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete={mode === 'unclaimed' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {submitting
                ? 'Entrando...'
                : mode === 'unclaimed'
                ? 'Salvar Acesso e Entrar'
                : 'Entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
