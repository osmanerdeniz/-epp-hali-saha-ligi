
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

async function hashCode(value) {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function makeInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));

  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export default function AuthPanel({ session, onSignOut }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [players, setPlayers] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [createdInvite, setCreatedInvite] = useState('');

  const claimStarted = useRef('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.has('reset')) {
      setMode('update');
    }

    const invite = params.get('invite');

    if (invite) {
      setInviteInput(invite);
      setMode('register');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function checkAdmin() {
      if (!session?.user) {
        setIsAdmin(false);
        setPlayers([]);
        return;
      }

      setCheckingAdmin(true);

      const { data, error: rpcError } = await supabase.rpc(
        'is_league_admin',
        { p_league_id: LEAGUE_ID }
      );

      if (cancelled) return;

      if (rpcError) {
        setIsAdmin(false);
        setError(`Yönetici yetkisi kontrol edilemedi: ${rpcError.message}`);
        setCheckingAdmin(false);
        return;
      }

      const admin = data === true;
      setIsAdmin(admin);
      setCheckingAdmin(false);

      if (!admin) {
        setPlayers([]);
        return;
      }

      const { data: playerData, error: playerError } = await supabase
        .from('players')
        .select('id, first_name, last_name, auth_user_id, is_active, is_guest')
        .eq('league_id', LEAGUE_ID)
        .eq('is_active', true)
        .eq('is_guest', false)
        .is('auth_user_id', null)
        .order('first_name', { ascending: true });

      if (cancelled) return;

      if (playerError) {
        setError(`Oyuncular yüklenemedi: ${playerError.message}`);
      } else {
        setPlayers(playerData || []);
      }
    }

    checkAdmin();

    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    let cancelled = false;

    async function claimInvite() {
      const params = new URLSearchParams(window.location.search);
      const inviteCode = params.get('invite');
      const user = session?.user;

      if (!inviteCode || !user) return;

      const claimKey = `${user.id}:${inviteCode}`;

      if (claimStarted.current === claimKey) return;
      claimStarted.current = claimKey;

      setLoading(true);
      setError('');
      setMessage('Davet kodu kontrol ediliyor...');

      try {
        if (!user.email_confirmed_at) {
          setMessage('Devam etmek için e-posta adresinizi doğrulamalısınız.');
          return;
        }

        const codeHash = await hashCode(inviteCode);

        const { error: claimError } = await supabase.rpc(
          'claim_player_registration_invite',
          { p_code_hash: codeHash }
        );

        if (cancelled) return;

        if (claimError) {
          setError(`Hesap eşleştirilemedi: ${claimError.message}`);
          setMessage('');
          claimStarted.current = '';
          return;
        }

        params.delete('invite');
        const remainingQuery = params.toString();

        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ''}`
        );

        setInviteInput('');
        setMode('login');
        setMessage('Oyuncu hesabınız başarıyla eşleştirildi.');
      } catch (claimException) {
        if (!cancelled) {
          setError(claimException.message || 'Davet işlemi tamamlanamadı.');
          setMessage('');
          claimStarted.current = '';
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    claimInvite();

    return () => {
      cancelled = true;
    };
  }, [session]);

  async function handleLogin(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (loginError) {
      setError(loginError.message);
    }

    setLoading(false);
  }

  async function handleRegister(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    if (!inviteInput.trim()) {
      setError('Kayıt olmak için davet kodu gereklidir.');
      setLoading(false);
      return;
    }

    if (password.length < 8) {
      setError('Şifre en az 8 karakter olmalıdır.');
      setLoading(false);
      return;
    }

    try {
      const redirectUrl = new URL(window.location.origin);
      redirectUrl.searchParams.set('invite', inviteInput.trim());

      const { data, error: registerError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectUrl.toString(),
        },
      });

      if (registerError) {
        setError(registerError.message);
      } else if (data.session) {
        setMessage('Hesap oluşturuldu. Oyuncu eşleştirmesi yapılıyor...');
      } else {
        setMessage(
          'Kayıt oluşturuldu. E-posta adresinize gelen doğrulama bağlantısına tıklayın.'
        );
      }
    } catch (registerException) {
      setError(registerException.message || 'Kayıt işlemi başarısız.');
    }

    setLoading(false);
  }

  async function handleForgotPassword(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/?reset=1`,
      }
    );

    if (resetError) {
      setError(resetError.message);
    } else {
      setMessage('Şifre yenileme bağlantısı e-posta adresinize gönderildi.');
    }

    setLoading(false);
  }

  async function handleUpdatePassword(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    if (password.length < 8) {
      setError('Şifre en az 8 karakter olmalıdır.');
      setLoading(false);
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      setError(updateError.message);
    } else {
      setMessage('Şifreniz başarıyla güncellendi.');
      setPassword('');
      setMode('login');

      const params = new URLSearchParams(window.location.search);
      params.delete('reset');
      const remainingQuery = params.toString();

      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ''}`
      );
    }

    setLoading(false);
  }

  async function handleCreateInvite(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    setCreatedInvite('');

    if (!isAdmin) {
      setError('Bu işlem için yönetici yetkisi gereklidir.');
      setLoading(false);
      return;
    }

    if (!selectedPlayer) {
      setError('Lütfen bir oyuncu seçin.');
      setLoading(false);
      return;
    }

    if (!inviteEmail.trim()) {
      setError('Oyuncunun e-posta adresini girin.');
      setLoading(false);
      return;
    }

    try {
      const rawCode = makeInviteCode();
      const codeHash = await hashCode(rawCode);

      const { error: inviteError } = await supabase.rpc(
        'create_player_registration_invite',
        {
          p_player_id: selectedPlayer,
          p_email: inviteEmail.trim(),
          p_code_hash: codeHash,
        }
      );

      if (inviteError) {
        setError(inviteError.message);
      } else {
        const link = new URL(window.location.origin);
        link.searchParams.set('invite', rawCode);

        setCreatedInvite(link.toString());
        setMessage('Davet bağlantısı oluşturuldu. Bağlantıyı oyuncuya iletin.');
        setSelectedPlayer('');
        setInviteEmail('');
      }
    } catch (inviteException) {
      setError(inviteException.message || 'Davet oluşturulamadı.');
    }

    setLoading(false);
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(createdInvite);
      setMessage('Davet bağlantısı kopyalandı.');
    } catch {
      setError('Bağlantı otomatik kopyalanamadı. Bağlantıyı seçip kopyalayın.');
    }
  }

  const inputStyle = {
    width: '100%',
    padding: '12px',
    borderRadius: '8px',
    border: '1px solid #34445f',
    background: '#101d33',
    color: '#fff',
    boxSizing: 'border-box',
    fontSize: '15px',
  };

  const buttonStyle = {
    width: '100%',
    padding: '12px',
    border: 'none',
    borderRadius: '8px',
    background: '#e63946',
    color: '#fff',
    fontWeight: 700,
    fontSize: '15px',
    cursor: 'pointer',
    opacity: loading ? 0.6 : 1,
  };

  const secondaryButtonStyle = {
    ...buttonStyle,
    background: '#263954',
  };

  if (session?.user) {
    return (
      <section
        style={{
          background: '#172943',
          color: '#fff',
          padding: '18px',
          borderRadius: '12px',
          marginTop: '16px',
        }}
      >
        <h3 style={{ marginTop: 0 }}>Hesap Bilgileri</h3>

        <p style={{ overflowWrap: 'anywhere' }}>
          Giriş yapılan hesap: <strong>{session.user.email}</strong>
        </p>

        {checkingAdmin ? (
          <p>Yönetici yetkisi kontrol ediliyor...</p>
        ) : isAdmin ? (
          <>
            <p style={{ color: '#7ee0a3' }}>
              Yönetici yetkisi doğrulandı.
            </p>

            <h3>Davet Bağlantısı Oluştur</h3>

            <form onSubmit={handleCreateInvite}>
              <label
                htmlFor="invite-player"
                style={{ display: 'block', marginBottom: '6px' }}
              >
                Oyuncu
              </label>

              <select
                id="invite-player"
                value={selectedPlayer}
                onChange={(event) => setSelectedPlayer(event.target.value)}
                style={{ ...inputStyle, marginBottom: '12px' }}
                required
              >
                <option value="">Oyuncu seçin</option>
                {players.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.first_name} {player.last_name}
                  </option>
                ))}
              </select>

              <label
                htmlFor="invite-email"
                style={{ display: 'block', marginBottom: '6px' }}
              >
                Oyuncunun e-posta adresi
              </label>

              <input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="ornek@mail.com"
                style={{ ...inputStyle, marginBottom: '12px' }}
                required
              />

              <button type="submit" disabled={loading} style={buttonStyle}>
                {loading ? 'Oluşturuluyor...' : 'Davet Bağlantısı Oluştur'}
              </button>
            </form>

            {players.length === 0 && (
              <p>Davete uygun, hesabı eşleştirilmemiş aktif oyuncu bulunamadı.</p>
            )}

            {createdInvite && (
              <div style={{ marginTop: '14px' }}>
                <p>Davet bağlantısı:</p>
                <input
                  readOnly
                  value={createdInvite}
                  onFocus={(event) => event.target.select()}
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={copyInvite}
                  style={{ ...secondaryButtonStyle, marginTop: '8px' }}
                >
                  Bağlantıyı Kopyala
                </button>
              </div>
            )}
          </>
        ) : (
          <p>Bu hesapta yönetici yetkisi bulunmuyor.</p>
        )}

        {message && <p style={{ color: '#7ee0a3' }}>{message}</p>}
        {error && <p style={{ color: '#ff8585' }}>{error}</p>}

        <button
          type="button"
          onClick={onSignOut}
          style={{ ...secondaryButtonStyle, marginTop: '14px' }}
        >
          Çıkış Yap
        </button>
      </section>
    );
  }

  return (
    <section
      style={{
        background: '#172943',
        color: '#fff',
        padding: '18px',
        borderRadius: '12px',
        marginTop: '16px',
      }}
    >
      <h3 style={{ marginTop: 0 }}>
        {mode === 'login' && 'Üye Girişi'}
        {mode === 'register' && 'Oyuncu Kaydı'}
        {mode === 'forgot' && 'Şifremi Unuttum'}
        {mode === 'update' && 'Yeni Şifre Belirle'}
      </h3>

      <form
        onSubmit={
          mode === 'login'
            ? handleLogin
            : mode === 'register'
              ? handleRegister
              : mode === 'forgot'
                ? handleForgotPassword
                : handleUpdatePassword
        }
      >
        {(mode === 'login' ||
          mode === 'register' ||
          mode === 'forgot') && (
          <>
            <label
              htmlFor="auth-email"
              style={{ display: 'block', marginBottom: '6px' }}
            >
              E-posta
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="E-posta adresiniz"
              style={{ ...inputStyle, marginBottom: '12px' }}
              required
            />
          </>
        )}

        {mode === 'register' && (
          <>
            <label
              htmlFor="auth-invite"
              style={{ display: 'block', marginBottom: '6px' }}
            >
              Davet Kodu
            </label>
            <input
              id="auth-invite"
              value={inviteInput}
              onChange={(event) => setInviteInput(event.target.value)}
              placeholder="Size gönderilen davet kodu"
              style={{ ...inputStyle, marginBottom: '12px' }}
              required
            />
          </>
        )}

        {(mode === 'login' ||
          mode === 'register' ||
          mode === 'update') && (
          <>
            <label
              htmlFor="auth-password"
              style={{ display: 'block', marginBottom: '6px' }}
            >
              {mode === 'update' ? 'Yeni Şifre' : 'Şifre'}
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={
                mode === 'login'
                  ? 'current-password'
                  : 'new-password'
              }
              placeholder="En az 8 karakter"
              style={{ ...inputStyle, marginBottom: '12px' }}
              minLength={8}
              required
            />
          </>
        )}

        <button type="submit" disabled={loading} style={buttonStyle}>
          {loading
            ? 'Lütfen bekleyin...'
            : mode === 'login'
              ? 'Giriş Yap'
              : mode === 'register'
                ? 'Kayıt Ol'
                : mode === 'forgot'
                  ? 'Şifre Yenileme Bağlantısı Gönder'
                  : 'Şifreyi Güncelle'}
        </button>
      </form>

      {mode === 'login' && (
        <div style={{ display: 'grid', gap: '8px', marginTop: '12px' }}>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setMessage('');
            }}
            style={secondaryButtonStyle}
          >
            Davet Koduyla Kayıt Ol
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('forgot');
              setError('');
              setMessage('');
            }}
            style={secondaryButtonStyle}
          >
            Şifremi Unuttum
          </button>
        </div>
      )}

      {mode !== 'login' && mode !== 'update' && (
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError('');
            setMessage('');
          }}
          style={{ ...secondaryButtonStyle, marginTop: '8px' }}
        >
          Giriş Ekranına Dön
        </button>
      )}

      {message && <p style={{ color: '#7ee0a3' }}>{message}</p>}
      {error && <p style={{ color: '#ff8585' }}>{error}</p>}
    </section>
  );
}
