'use client';

import {useEffect, useRef, useState} from 'react';
import {createRecoveryClient} from '@/lib/supabase';
import PasswordForm from '../password-form';

async function openRecoverySession() {
  const url = new URL(window.location.href);
  const params = new URLSearchParams(url.hash.slice(1));
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  window.history.replaceState(window.history.state, '', url.pathname);

  if (params.get('type') !== 'recovery' || !access_token || !refresh_token) return null;

  const client = createRecoveryClient();
  const {data, error} = await client.auth.setSession({access_token, refresh_token});
  return error || !data.session ? null : client;
}

export default function RecoveryPage() {
  const [state, setState] = useState<'loading' | 'invalid' | 'ready' | 'saved'>('loading');
  const [client, setClient] = useState<ReturnType<typeof createRecoveryClient> | null>(null);
  const [loginUrl, setLoginUrl] = useState('');
  const attempt = useRef<ReturnType<typeof openRecoverySession> | null>(null);

  useEffect(() => {
    let active = true;
    setLoginUrl(window.location.pathname.replace(/recuperar-senha(?:\.html|\/)?$/, ''));
    attempt.current ??= openRecoverySession();
    void attempt.current.then(recovery => {
      if (!active) return;
      setClient(recovery);
      setState(recovery ? 'ready' : 'invalid');
    }).catch(() => {
      if (active) setState('invalid');
    });
    return () => {active = false;};
  }, []);

  return <main className="auth-page"><section className="panel auth-card">
    <h1>Redefinir senha</h1>
    {state === 'loading' && <p role="status">Verificando link…</p>}
    {state === 'invalid' && <p role="alert">Este link é inválido ou expirou. Volte ao login e solicite um novo link em “Esqueci minha senha”.</p>}
    {state === 'ready' && client && <PasswordForm save={async password => {
      const result = await client.auth.updateUser({password});
      if (!result.error) {
        // The recovery client has no shared storage, even if ending the session fails.
        void client.auth.signOut({scope: 'local'}).catch(() => {});
      }
      return result;
    }} onSaved={() => {setClient(null); setState('saved');}}/>}
    {state === 'saved' && <p role="status">Senha alterada. Volte ao login para entrar com a nova senha.</p>}
    {loginUrl && <a href={loginUrl}>Voltar para o login</a>}
  </section></main>;
}
