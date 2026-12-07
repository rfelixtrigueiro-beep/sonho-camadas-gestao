'use client';

import {useState, type FormEvent} from 'react';
import type {AuthError} from '@supabase/supabase-js';

type Props = {
  authenticated?: boolean;
  save: (password: string, currentPassword: string, nonce: string) => Promise<{error: AuthError | null}>;
  reauthenticate?: () => Promise<{error: AuthError | null}>;
  onSaved?: () => void;
};

export default function PasswordForm({authenticated, save, reauthenticate, onSaved}: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [nonce, setNonce] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setMessage('A confirmação precisa ser igual à nova senha.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const {error} = await save(password, currentPassword, nonce.trim());
      if (!error) {
        setCurrentPassword('');
        setPassword('');
        setConfirmation('');
        setNonce('');
        setNeedsCode(false);
        setMessage('Senha alterada com sucesso.');
        onSaved?.();
      } else if (error.code === 'reauthentication_needed' && reauthenticate) {
        const result = await reauthenticate();
        setNeedsCode(!result.error);
        setMessage(result.error ? 'Não foi possível enviar o código de confirmação.' : 'Confira seu e-mail e informe o código de confirmação.');
      } else if (error.code === 'reauthentication_not_valid') {
        setMessage('Código de confirmação inválido ou expirado.');
      } else if (error.code === 'same_password') {
        setMessage('Escolha uma senha diferente da atual.');
      } else if (error.code === 'weak_password') {
        setMessage('Escolha uma senha mais forte, com letras, números e símbolos.');
      } else if (error.code === 'invalid_credentials' || error.code === 'current_password_invalid') {
        setMessage('Confira sua senha atual.');
      } else if (error.status === 429) {
        setMessage('Muitas tentativas. Aguarde alguns minutos.');
      } else if (error.status === 401 || error.code === 'session_not_found' || error.name === 'AuthSessionMissingError') {
        setMessage(authenticated ? 'Sua sessão expirou. Entre novamente.' : 'Sua sessão expirou. Solicite um novo link.');
      } else {
        setMessage('Não foi possível alterar a senha. Tente novamente.');
      }
    } catch {
      setMessage('Sem conexão. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit}>
    {authenticated && <label>Senha atual<input type="password" value={currentPassword}
      onChange={event => setCurrentPassword(event.target.value)} autoComplete="current-password" required disabled={busy}/></label>}
    <label>Nova senha<input type="password" value={password} onChange={event => setPassword(event.target.value)}
      autoComplete="new-password" minLength={8} required disabled={busy}/></label>
    <small>Use pelo menos 8 caracteres.</small>
    <label>Confirmar nova senha<input type="password" value={confirmation} onChange={event => setConfirmation(event.target.value)}
      autoComplete="new-password" minLength={8} required disabled={busy}/></label>
    {needsCode && <label>Código de confirmação<input value={nonce} onChange={event => setNonce(event.target.value)}
      inputMode="numeric" autoComplete="one-time-code" required disabled={busy}/></label>}
    <button disabled={busy}>{busy ? 'Salvando…' : 'Salvar nova senha'}</button>
    <p role="status">{message}</p>
  </form>;
}
