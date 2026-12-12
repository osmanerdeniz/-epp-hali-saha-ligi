
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

async function hashCode(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function makeInviteCode() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);

  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

export default function AuthPanel({ session, onSignOut }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const [players, setPlayers] = useState([]);
  const [invitePlayer, setInvitePlayer] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState('');

  const claimStarted = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite');
    const reset = params.get('reset');

    if (code) {
      setInviteCode(code);
      setMode('register');
    }

    if (reset === '1') {
      setMode('update');
    }
  }, []);

  useEffect(() => {
    if (!session || !inviteCode || claimStarted.current) return;

    claimStarted.current = true;

    async function claimInvite() {
      setLoading(true);
      setMessage('Oyuncu hesabı eşleştiriliyor...');

      try {
        const codeHash = await hashCode(inviteCode);

        const { error } = await supabase.rpc(
          'claim_player_registration_invite',
          { p_code_hash: codeHash }
        );

        if (error) throw error;

        setMessage('Hesabın oyuncu profiline başarıyla bağlandı.');

        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        );

        setInviteCode('');
      } catch (error) {
        setMessage(`Oyuncu eşleştirme başarısız: ${error.message}`);
        claimStarted.current = false;
      }

      setLoading(false);
    }

    claimInvite();
  }, [session, inviteCode]);

  useEffect(() => {
    if (!session) {
      setPlayers([]);
      return;
    }

    async function loadPlayers() {
      const { data, error } = await supabase
        .from('players')
        .select('id, first_name, last_name, auth_user_id, is_active, is_guest')
        .eq('league_id', LEAGUE_ID)
        .order('first_name');

      if (!error) setPlayers(data || []);
    }

    loadPlayers();
  }, [session]);

  async function handleLogin(event) {
    event.preventDefault();
    setLoading(true);
    setMessage('');

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });

    setMessage(error ? `Giriş yapılamadı: ${error.message}` : 'Giriş başarılı.');
    setLoading(false);
  }

  async function handleRegister(event) {
    event.preventDefault();

    if (!inviteCode.trim()) {
      setMessage('Oyuncu davet kodu gereklidir.');
      return;
    }

    if (password.length < 8) {
      setMessage('Şifre en az 8 karakter olmalıdır.');
      return;
    }

    setLoading(true);
    setMessage('');

    const redirectUrl = new URL(window.location.origin);
    redirectUrl.searchParams.set('invite', inviteCode.trim());

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: redirectUrl.toString()
      }
    });

    if (error) {
      setMessage(`Kayıt oluşturulamadı: ${error.message}`);
    } else if (data.session) {
      setMessage('Hesap oluşturuldu. Oyuncu bağlantısı kontrol ediliyor...');
    } else {
      setMessage(
        'Kayıt oluşturuldu. E-posta adresine gelen doğrulama bağlantısına tıkla.'
      );
    }

    setLoading(false);
  }

  async function handleForgotPassword(event) {
    event.preventDefault();
    setLoading(true);
    setMessage('');

    const redirectUrl = `${window.location.origin}/?reset=1`;

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      { redirectTo: redirectUrl }
    );

    setMessage(
      error
        ? `Şifre yenileme e-postası gönderilemedi: ${error.message}`
        : 'Şifre yenileme bağlantısı e-posta adresine gönderildi.'
    );

    setLoading(false);
  }

  async function handleUpdatePassword(event) {
    event.preventDefault();

    if (newPassword.length < 8) {
      setMessage('Yeni şifre en az 8 karakter olmalıdır.');
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    });

    setMessage(
      error
        ? `Şifre güncellenemedi: ${error.message}`
        : 'Şifren başarıyla güncellendi.'
    );

    if (!error) {
      setNewPassword('');
      window.history.replaceState({}, document.title, window.location.pathname);
      setMode('login');
    }

    setLoading(false);
  }

  async function createInvite(event) {
    event.preventDefault();

    if (!invitePlayer || !inviteEmail.trim()) {
      setMessage('Oyuncu ve e-posta adresi seçilmelidir.');
      return;
    }

    setLoading(true);
    setMessage('');
    setInviteLink('');

    try {
      const code = makeInviteCode();
      const codeHash = await hashCode(code);

      const { error } = await supabase.rpc(
        'create_player_registration_invite',
        {
          p_player_id: invitePlayer,
          p_email: inviteEmail.trim(),
          p_code_hash: codeHash
        }
      );

      if (error) throw error;

      const link = new URL(window.location.origin);
      link.searchParams.set('invite', code);

      setInviteLink(link.toString());
      setMessage(
        'Davet bağlantısı oluşturuldu. Bu bağlantıyı ilgili oyuncuya ilet.'
      );
    } catch (error) {
      setMessage(`Davet oluşturulamadı: ${error.message}`);
    }

    setLoading(false);
  }

  if (session) {
    return (
      <div className="auth-panel">
        <h3>Hesap bilgileri</h3>
        <p>Giriş yapılan hesap: {session.user.email}</p>

        <button type="button" onClick={onSignOut}>
          Çıkış yap
        </button>

        <hr />

        <h3>Oyuncu daveti oluştur</h3>
        <p className="muted">
          Bu işlem yalnızca lig yöneticisi hesabıyla kullanılabilir.
        </p>

        <form onSubmit={createInvite}>
          <label>Oyuncu</label>
          <select
            value={invitePlayer}
            onChange={event => setInvitePlayer(event.target.value)}
            required
          >
            <option value="">Oyuncu seç</option>
            {players
              .filter(player =>
                player.is_active &&
                !player.is_guest &&
                !player.auth_user_id
              )
              .map(player => (
                <option key={player.id} value={player.id}>
                  {player.first_name} {player.last_name}
                </option>
              ))}
          </select>

          <label>Oyuncunun e-posta adresi</label>
          <input
            type="email"
            value={inviteEmail}
            onChange={event => setInviteEmail(event.target.value)}
            required
          />

          <button className="primary" disabled={loading}>
            Davet bağlantısı oluştur
          </button>
        </form>

        {inviteLink && (
          <div className="notice">
            <strong>Oyuncuya gönderilecek bağlantı:</strong>
            <input readOnly value={inviteLink} onFocus={event => event.target.select()} />
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(inviteLink)}
            >
              Bağlantıyı kopyala
            </button>
          </div>
        )}

        {message && <div className="notice">{message}</div>}
      </div>
    );
  }

  return (
    <div className="auth-panel">
      <h2>Oyuncu hesabı</h2>

      {mode === 'login' && (
        <>
          <form onSubmit={handleLogin}>
            <label>E-posta</label>
            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              required
            />

            <label>Şifre</label>
            <input
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
            />

            <button className="primary" disabled={loading}>
              Giriş yap
            </button>
          </form>

          <button type="button" onClick={() => setMode('register')}>
            Oyuncu hesabı oluştur
          </button>

          <button type="button" onClick={() => setMode('forgot')}>
            Şifremi unuttum
          </button>
        </>
      )}

      {mode === 'register' && (
        <form onSubmit={handleRegister}>
          <h3>Yeni oyuncu hesabı</h3>

          <label>Davet kodu</label>
          <input
            value={inviteCode}
            onChange={event => setInviteCode(event.target.value)}
            required
          />

          <label>E-posta</label>
          <input
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
          />

          <label>Kendi şifreni oluştur</label>
          <input
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            minLength={8}
            required
          />

          <button className="primary" disabled={loading}>
            Hesap oluştur
          </button>

          <button type="button" onClick={() => setMode('login')}>
            Giriş ekranına dön
          </button>
        </form>
      )}

      {mode === 'forgot' && (
        <form onSubmit={handleForgotPassword}>
          <h3>Şifremi unuttum</h3>

          <label>E-posta adresin</label>
          <input
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
          />

          <button className="primary" disabled={loading}>
            Şifre yenileme bağlantısı gönder
          </button>

          <button type="button" onClick={() => setMode('login')}>
            Geri dön
          </button>
        </form>
      )}

      {mode === 'update' && (
        <form onSubmit={handleUpdatePassword}>
          <h3>Yeni şifre belirle</h3>

          <label>Yeni şifre</label>
          <input
            type="password"
            value={newPassword}
            onChange={event => setNewPassword(event.target.value)}
            minLength={8}
            required
          />

          <button className="primary" disabled={loading}>
            Şifremi güncelle
          </button>
        </form>
      )}

      {loading && <p>İşlem yapılıyor...</p>}
      {message && <div className="notice">{message}</div>}
    </div>
  );
}
