import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Loader2, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { GasApiError } from '../lib/api/gasClient';

export const TokenView = () => {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const loginWithToken = useAppStore((state) => state.loginWithToken);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = token.trim();
    if (!cleaned) {
      setError('Ingresa tu token de acceso.');
      return;
    }

    setError('');
    setIsVerifying(true);
    try {
      await loginWithToken(cleaned);
      navigate('/app/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof GasApiError) {
        if (err.code === 'UNAUTHORIZED') {
          setError('Token inválido o revocado. Verifica tu credencial de acceso.');
        } else if (err.code === 'TOKEN_EXPIRED') {
          setError('Este token ha expirado. Solicita uno nuevo al administrador.');
        } else {
          setError(err.message);
        }
      } else {
        setError('No se pudo validar tu acceso. Intenta nuevamente.');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-[100svh] flex items-center justify-center bg-background p-4 relative overflow-hidden">
      <Link
        to="/"
        className="absolute top-6 left-6 flex items-center text-sm font-medium text-muted-foreground hover:text-primary transition-colors z-20 group"
      >
        <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
        Volver al inicio
      </Link>

      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-primary/20 rounded-full blur-[120px] pointer-events-none opacity-50" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-secondary/20 rounded-full blur-[120px] pointer-events-none opacity-50" />

      <div className="w-full max-w-md p-8 bg-card/85 backdrop-blur-xl rounded-3xl border border-border/60 shadow-2xl animate-in zoom-in-95 duration-500 z-10">
        <div className="text-center mb-8">
          <div className="mx-auto h-20 w-20 bg-gradient-to-br from-primary to-orange-400 rounded-3xl flex items-center justify-center text-white text-3xl font-bold font-belanosima mb-5 shadow-xl transform rotate-3">
            CF
          </div>
          <h2 className="text-3xl font-bold font-belanosima tracking-tight text-foreground">
            Acceso a la Plataforma
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Tu credencial se valida en tiempo real con el servidor seguro de CFBND.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <label htmlFor="token" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Token de acceso
            </label>
            <div className="relative">
              <input
                id="token"
                name="token"
                type={showToken ? 'text' : 'password'}
                required
                disabled={isVerifying}
                autoComplete="current-password"
                spellCheck={false}
                className="block w-full pl-4 pr-12 py-3.5 rounded-2xl border-2 border-border/60 bg-background/70 placeholder:text-muted-foreground/50 text-foreground focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all font-mono text-sm"
                placeholder="cfb_••••••••••••••••"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (error) setError('');
                }}
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground transition-colors rounded-lg"
                tabIndex={-1}
                aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 text-destructive text-sm font-medium bg-destructive/10 p-3.5 rounded-xl border border-destructive/20">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 border border-transparent text-base font-bold rounded-2xl text-white bg-primary hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary shadow-lg hover:shadow-primary/30 transition-all active:scale-[0.99]"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Verificando acceso...
              </>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5" />
                Ingresar al Sistema
              </>
            )}
          </button>
        </form>

        <p className="mt-7 text-center text-xs text-muted-foreground/70">
          CFBND Plataforma &copy; {new Date().getFullYear()} — Sesión segura en memoria
        </p>
      </div>
    </div>
  );
};
