import {useLeagueId} from './LeagueScope';
import React, { useEffect, useState, useRef, useSyncExternalStore } from 'react';
import { supabase, passwordRecovery, clearPasswordRecoveryMarker } from './supabase';
import AccountProfile from './AccountProfile';


async function hashCode(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);

  return Array.from(new Uint8Array(hash))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function makeInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));

  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function getInitialMode() {
  const params = new URLSearchParams(window.location.search);

  if (params.has('invite')) return 'register';

  return 'login';
}

function removeQueryParameter(name) {
  const url = new URL(window.location.href);
  url.searchParams.delete(name);

  window.history.replaceState(
    {},
    '',
    url.pathname + url.search + url.hash
  );
}

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

export default function AuthPanel({
  session,
  onSignOut,
  onProfileChanged,
  showAdminTools = true,
  profilePlayer = null,
  multiLeague = false
}) {
  const LEAGUE_ID = useLeagueId();
  const [mode, setMode] = useState(getInitialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const recoveryUserId = useSyncExternalStore(passwordRecovery.subscribe, passwordRecovery.getSnapshot);
  const recoveryActive = Boolean(recoveryUserId && recoveryUserId === session?.user?.id);
  useEffect(() => { setPassword(''); }, [recoveryActive]);

  const [inviteInput, setInviteInput] = useState(
    () =>
      new URLSearchParams(
        window.location.search
      ).get('invite') || ''
  );

  const [players, setPlayers] = useState([]);
  const [myPlayer, setMyPlayer] = useState(null);

  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [createdInvite, setCreatedInvite] = useState('');
  const [inviteHistory, setInviteHistory] = useState([]);
  const [inviteNames, setInviteNames] = useState({});
  const [inviteHistoryError, setInviteHistoryError] = useState('');

  const [isAdmin, setIsAdmin] = useState(false);
  const [isMainAdmin, setIsMainAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const claimStarted = useRef('');

  async function fetchAccount(userId) {
    const results = await Promise.all([
      supabase.rpc('is_league_admin', {
        p_league_id: LEAGUE_ID
      }),

      supabase.rpc('is_main_admin', {
        p_league_id: LEAGUE_ID
      }),

      supabase
        .from('players')
        .select(
          'id, first_name, last_name, is_active, is_guest'
        )
        .eq('league_id', LEAGUE_ID)
        .eq('auth_user_id', userId)
        .maybeSingle()
    ]);

    const [admin, mainAdmin, player] =
      results.map(checkResult);

    let availablePlayers = [];

    if (admin === true && showAdminTools) {
      availablePlayers = checkResult(
        await supabase
          .from('players')
          .select('id, first_name, last_name')
          .eq('league_id', LEAGUE_ID)
          .eq('is_active', true)
          .eq('is_guest', false)
          .is('auth_user_id', null)
          .order('first_name')
      ) || [];
    }

    return {
      admin: admin === true,
      mainAdmin: mainAdmin === true,
      player,
      availablePlayers
    };
  }

  function applyAccount(data) {
    setIsAdmin(data.admin);
    setIsMainAdmin(data.mainAdmin);
    setMyPlayer(data.player);
    setPlayers(data.availablePlayers);
  }

  async function refreshAccount() {
    if (!session?.user?.id) return;

    const data = await fetchAccount(
      session.user.id
    );

    applyAccount(data);
  }

  useEffect(() => {
    let cancelled = false;

    setIsAdmin(false);
    setIsMainAdmin(false);
    setPlayers([]);
    setMyPlayer(null);
    setCreatedInvite('');
    setCheckingAdmin(false);

    if (!supabase || !session?.user?.id) return;

    async function initialize() {
      setCheckingAdmin(true);

      try {
        const data = await fetchAccount(
          session.user.id
        );

        if (!cancelled) {
          applyAccount(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            `Hesap bilgileri yüklenemedi: ${err.message}`
          );
        }
      } finally {
        if (!cancelled) {
          setCheckingAdmin(false);
        }
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  async function fetchInviteHistory() {
    const [history, names] = await Promise.all([
      supabase.rpc('get_player_registration_invites', { p_league_id: LEAGUE_ID }),
      supabase.from('players').select('id,first_name,last_name').eq('league_id', LEAGUE_ID).eq('is_active',true)
    ]);
    const activeNames=Object.fromEntries((checkResult(names) || []).map(p => [p.id,p.first_name+' '+p.last_name]));
    return {
      history:(checkResult(history)||[]).filter(invite=>Object.hasOwn(activeNames,invite.player_id)),
      names:activeNames
    };
  }

  async function refreshInviteHistory() {
    try {
      const data = await fetchInviteHistory();
      setInviteHistory(data.history);
      setInviteNames(data.names);
      setInviteHistoryError('');
    } catch (err) {
      setInviteHistoryError('Davetler yüklenemedi: ' + err.message);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setInviteHistory([]); setInviteNames({}); setInviteHistoryError('');
    if (!session?.user?.id || !isAdmin || !showAdminTools) return;
    fetchInviteHistory().then(data => {
      if (!cancelled) { setInviteHistory(data.history); setInviteNames(data.names); }
    }).catch(err => {
      if (!cancelled) setInviteHistoryError('Davetler yüklenemedi: ' + err.message);
    });
    return () => { cancelled = true; };
  }, [session?.user?.id, isAdmin, showAdminTools]);

  async function revokeInvite(playerId) {
    if (!isAdmin || loading || !window.confirm('Bu oyuncunun bekleyen davetleri geçersiz kılınsın mı?')) return;
    await runAction(async () => {
      const count = checkResult(await supabase.rpc('revoke_player_registration_invite', { p_player_id: playerId }));
      setCreatedInvite('');
      await refreshInviteHistory();
      setMessage(count > 0 ? 'Davet iptal edildi.' : 'Geçerli bekleyen davet bulunamadı.');
    });
  }

  async function runAction(action) {
    if (!supabase || loading) return;

    setLoading(true);
    setError('');
    setMessage('');

    try {
      await action();
    } catch (err) {
      setError(
        err.message || 'İşlem tamamlanamadı.'
      );
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setPassword('');
    setError('');
    setMessage('');
  }

  async function handleLogin(event) {
    event.preventDefault();

    await runAction(async () => {
      if (inviteInput.trim()) {
        const url = new URL(window.location.href);

        url.searchParams.set(
          'invite',
          inviteInput.trim()
        );

        window.history.replaceState(
          {},
          '',
          url.pathname + url.search + url.hash
        );
      }

      checkResult(
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        })
      );

      setPassword('');
      setMessage('Giriş başarılı.');
    });
  }

  async function handleRegister(event) {
    event.preventDefault();

    await runAction(async () => {
      const code = inviteInput.trim();

      if (!code) {
        throw new Error(
          'Kayıt için davet kodu gereklidir.'
        );
      }

      if (password.length < 8) {
        throw new Error(
          'Şifre en az 8 karakter olmalıdır.'
        );
      }

      const redirectUrl =
        new URL(window.location.origin);

      redirectUrl.searchParams.set(
        'invite',
        code
      );

      const currentUrl =
        new URL(window.location.href);

      currentUrl.searchParams.set(
        'invite',
        code
      );

      window.history.replaceState(
        {},
        '',
        currentUrl.pathname +
        currentUrl.search +
        currentUrl.hash
      );

      const data = checkResult(
        await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo:
              redirectUrl.toString()
          }
        })
      );

      setPassword('');

      if (data.session) {
        setMessage(
          'Hesap oluşturuldu. Davet eşleştirmesi yapılacak.'
        );
      } else {
        setMessage(
          'E-posta adresine gönderilen doğrulama bağlantısını aç.'
        );
      }
    });
  }

  async function claimInvite(code) {
    if (
      !session?.user ||
      !code ||
      !supabase
    ) return;

    const claimKey =
      `${session.user.id}:${code}`;

    if (claimStarted.current === claimKey) {
      return;
    }

    claimStarted.current = claimKey;

    setLoading(true);
    setError('');
    setMessage(
      'Oyuncu hesabı eşleştiriliyor…'
    );

    try {
      if (!session.user.email_confirmed_at) {
        throw new Error(
          'Önce e-posta adresini doğrulamalısın.'
        );
      }

      const codeHash = await hashCode(code);

      const claimedLeague=checkResult(
        await supabase.rpc(
          multiLeague?'claim_player_registration_invite_v2':'claim_player_registration_invite',
          {
            p_code_hash: codeHash
          }
        )
      );

      removeQueryParameter('invite');

      setInviteInput('');
      setMode('login');

      setMessage(
        'Oyuncu hesabın başarıyla eşleştirildi.'
      );

      try {
        if(multiLeague&&onProfileChanged){
          const switched=await onProfileChanged(claimedLeague);
          if(switched===false)throw new Error('Davet ligi listede doğrulanamadı.');
        }else{
          await refreshAccount();
          if(onProfileChanged)await onProfileChanged();
        }
      } catch (refreshError) {
        setError(
          'Hesap eşleştirildi ancak bilgiler yenilenemedi. Sayfayı yenile.'
        );
      }
    } catch (err) {
      claimStarted.current = '';

      setMessage('');
      setError(
        `Hesap eşleştirilemedi: ${err.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (
      !session?.user?.id ||
      !session.user.email_confirmed_at ||
      recoveryActive
    ) return;

    const code = new URLSearchParams(
      window.location.search
    ).get('invite');

    if (code) {
      claimInvite(code);
    }
  }, [
    session?.user?.id,
    session?.user?.email_confirmed_at,
    mode,
    recoveryActive
  ]);

  async function handleForgotPassword(event) {
    event.preventDefault();

    await runAction(async () => {
      checkResult(
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo:
              `${window.location.origin}/?reset=1`
          }
        )
      );

      setMessage(
        'Şifre yenileme talebi gönderildi. E-posta kutunu kontrol et.'
      );
    });
  }

  async function handleUpdatePassword(event) {
    event.preventDefault();

    await runAction(async () => {
      const userId = session?.user?.id;
      if (!passwordRecovery.isActiveFor(userId)) {
        throw new Error('Geçerli şifre yenileme oturumu bulunamadı.');
      }

      // Check again against the SDK's current session before sending the password.
      const currentSession = checkResult(await supabase.auth.getSession())?.session;
      if (currentSession?.user?.id !== userId || !passwordRecovery.isActiveFor(userId)) {
        throw new Error('Şifre yenileme oturumu değişti. Yeni bir bağlantı iste.');
      }

      if (password.length < 8) {
        throw new Error(
          'Şifre en az 8 karakter olmalıdır.'
        );
      }

      checkResult(
        await supabase.auth.updateUser({
          password
        })
      );

      passwordRecovery.clear(userId);
      clearPasswordRecoveryMarker();

      setPassword('');
      setMode('login');

      setMessage(
        'Şifren başarıyla güncellendi.'
      );
    });
  }

  async function handleCreateInvite(event) {
    event.preventDefault();

    await runAction(async () => {
      if (!isAdmin) {
        throw new Error(
          'Yönetici yetkisi gereklidir.'
        );
      }

      if (
        !selectedPlayer ||
        !inviteEmail.trim()
      ) {
        throw new Error(
          'Oyuncu ve e-posta adresi zorunludur.'
        );
      }

      setCreatedInvite('');

      const rawCode = makeInviteCode();

      const codeHash =
        await hashCode(rawCode);

      checkResult(
        await supabase.rpc(
          'create_player_registration_invite',
          {
            p_player_id: selectedPlayer,
            p_email: inviteEmail.trim(),
            p_code_hash: codeHash
          }
        )
      );

      const link =
        new URL(window.location.origin);

      link.searchParams.set(
        'invite',
        rawCode
      );

      setCreatedInvite(link.toString());
      setSelectedPlayer('');
      setInviteEmail('');
      await refreshInviteHistory();

      setMessage(
        'Davet bağlantısı oluşturuldu. İlgili oyuncuya iletebilirsin.'
      );
    });
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(
        createdInvite
      );

      setError('');
      setMessage(
        'Davet bağlantısı kopyalandı.'
      );
    } catch {
      setError(
        'Otomatik kopyalama yapılamadı. Bağlantıyı seçerek kopyala.'
      );
    }
  }

  async function handleSignOut() {
    await runAction(async () => {
      if (onSignOut) {
        await onSignOut();
      } else {
        checkResult(
          await supabase.auth.signOut()
        );
      }

      setPassword('');
      setInviteInput('');
      setCreatedInvite('');
      setMyPlayer(null);
      setIsAdmin(false);
      setIsMainAdmin(false);

      claimStarted.current = '';

      removeQueryParameter('invite');
      removeQueryParameter('reset');

      setMode('login');
    });
  }

  function renderMessages() {
    return (
      <>
        {message && (
          <div
            className="notice success"
            role="status"
          >
            {message}
          </div>
        )}

        {error && (
          <div
            className="notice warning"
            role="alert"
          >
            {error}
          </div>
        )}
      </>
    );
  }

  if (!supabase) {
    return (
      <section className="panel">
        <h2>Hesap işlemleri</h2>

        <p>
          Supabase bağlantısı yapılandırılmadı.
        </p>
      </section>
    );
  }

  if (recoveryActive) {
    return (
      <section className="panel">
        <h2>Yeni şifre belirle</h2>
        <form onSubmit={handleUpdatePassword}>
          <label>
            Yeni şifre
            <input
              type="password"
              value={password}
              minLength={8}
              autoComplete="new-password"
              onChange={e => setPassword(e.target.value)}
              required
            />
          </label>
          <div className="actions">
            <button
              type="submit"
              className="primary"
              disabled={loading}
            >
              {loading ? 'Güncelleniyor…' : 'Şifreyi güncelle'}
            </button>
            <button type="button" disabled={loading} onClick={() => {
              passwordRecovery.clear(session?.user?.id);
              clearPasswordRecoveryMarker();
              changeMode('login');
            }}>Vazgeç</button>
          </div>
        </form>
        {renderMessages()}
      </section>
    );
  }

  if (session?.user) {
    return (
      <>
      {!showAdminTools&&profilePlayer?.is_active&&!profilePlayer.is_guest&&<AccountProfile key={session.user.id+':'+profilePlayer.id} player={profilePlayer} session={session}/>}
      <section className="panel">
        <h2>Hesap bilgilerim</h2>

        <article className="tile">
          <span>E-posta adresi</span>

          <p style={{ overflowWrap: 'anywhere' }}>
            <strong>
              {session.user.email}
            </strong>
          </p>

          {checkingAdmin ? (
            <p>Yetkiler kontrol ediliyor…</p>
          ) : (
            <>
              <p>
                Hesap türü:
                {' '}
                <strong>
                  {isMainAdmin
                    ? 'Ana yönetici'
                    : isAdmin
                      ? 'Yardımcı yönetici'
                      : myPlayer?.is_active
                        ? 'Lig oyuncusu'
                        : 'Üyelik doğrulanmadı'}
                </strong>
              </p>

              {myPlayer && (
                <p>
                  Oyuncu:
                  {' '}
                  {myPlayer.first_name}
                  {' '}
                  {myPlayer.last_name}
                </p>
              )}

              {myPlayer && (
                <p>
                  Durum:
                  {' '}
                  {myPlayer.is_active
                    ? 'Aktif'
                    : 'Pasif'}
                </p>
              )}
            </>
          )}
        </article>

        {!checkingAdmin && (!myPlayer || (multiLeague&&!showAdminTools)) && (
          <section className="panel">
            <h3>{multiLeague?'Başka lige katıl / davet kodu':'Oyuncu hesabını eşleştir'}</h3>

            <form
              onSubmit={event => {
                event.preventDefault();
                claimInvite(inviteInput.trim());
              }}
            >
              <label>
                Davet kodu

                <input
                  value={inviteInput}
                  onChange={e =>
                    setInviteInput(e.target.value)
                  }
                  required
                />
              </label>

              <button
                type="submit"
                className="primary"
                disabled={
                  loading ||
                  !inviteInput.trim()
                }
              >
                Hesabı eşleştir
              </button>
            </form>
          </section>
        )}

        {isAdmin && showAdminTools && (
          <section className="panel">
            <h3>Oyuncu daveti oluştur</h3>

            {players.length === 0 ? (
              <div className="empty">
                Davete uygun aktif oyuncu
                bulunmuyor.
              </div>
            ) : (
              <form
                onSubmit={handleCreateInvite}
              >
                <label>
                  Oyuncu

                  <select
                    value={selectedPlayer}
                    onChange={e =>
                      setSelectedPlayer(
                        e.target.value
                      )
                    }
                    required
                  >
                    <option value="">
                      Oyuncu seç
                    </option>

                    {players.map(player => (
                      <option
                        key={player.id}
                        value={player.id}
                      >
                        {player.first_name}
                        {' '}
                        {player.last_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Oyuncunun e-posta adresi

                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={e =>
                      setInviteEmail(
                        e.target.value
                      )
                    }
                    required
                  />
                </label>

                <button
                  type="submit"
                  className="primary"
                  disabled={loading}
                >
                  Davet bağlantısı oluştur
                </button>
              </form>
            )}

            {createdInvite && (
              <div className="notice">
                <p>
                  Oluşturulan davet bağlantısı
                </p>

                <input
                  readOnly
                  value={createdInvite}
                  onFocus={e =>
                    e.target.select()
                  }
                  style={{ width: '100%' }}
                />

                <button
                  type="button"
                  onClick={copyInvite}
                >
                  Bağlantıyı kopyala
                </button>
              </div>
            )}
            <h3>Kayıt davetleri</h3>
            <button type="button" disabled={loading} onClick={() => runAction(refreshInviteHistory)}>Davetleri yenile</button>
            {inviteHistoryError && <p role="alert">{inviteHistoryError}</p>}
            {!inviteHistoryError && inviteHistory.length === 0 && <p>Henüz davet kaydı bulunmuyor.</p>}
            {inviteHistory.map(invite => (
              <article className="tile" key={invite.invite_id}>
                <strong>{inviteNames[invite.player_id] || 'Oyuncu'}</strong>
                <p>{invite.email}</p>
                <p>{invite.invite_status === 'used' ? 'Kullanıldı' : invite.invite_status === 'pending' && new Date(invite.expires_at) > new Date() ? 'Bekliyor' : 'Süresi doldu / iptal edildi'}</p>
                <p>Son geçerlilik: {new Date(invite.expires_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</p>
                {invite.invite_status === 'pending' && new Date(invite.expires_at) > new Date() && (
                  <button type="button" className="danger" disabled={loading} onClick={() => revokeInvite(invite.player_id)}>Daveti iptal et</button>
                )}
              </article>
            ))}
          </section>
        )}

        {renderMessages()}

        <div className="actions">
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              runAction(async () => {
                await refreshAccount();
                if (onProfileChanged) await onProfileChanged();
                setMessage(
                  'Hesap bilgileri yenilendi.'
                );
              })
            }
          >
            Hesap bilgilerini yenile
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleSignOut}
          >
            Çıkış yap
          </button>
        </div>
      </section>
      </>
    );
  }

  const titles = {
    login: 'Üye girişi',
    register: 'Oyuncu hesabı oluştur',
    forgot: 'Şifremi unuttum'
  };

  return (
    <section className="panel">
      <h2>{titles[mode] || 'Üye girişi'}</h2>

      <form
        onSubmit={
          mode === 'register'
            ? handleRegister
            : mode === 'forgot'
              ? handleForgotPassword
              : handleLogin
        }
      >
        <label>
          E-posta adresi

          <input
            type="email"
            value={email}
            autoComplete="email"
            onChange={e =>
              setEmail(e.target.value)
            }
            required
          />
        </label>

        {mode === 'register' && (
          <label>
            Davet kodu

            <input
              value={inviteInput}
              onChange={e =>
                setInviteInput(e.target.value)
              }
              required
            />
          </label>
        )}

        {mode !== 'forgot' && (
          <label>
            Şifre

            <input
              type="password"
              value={password}
              minLength={
                mode === 'register'
                  ? 8
                  : undefined
              }
              autoComplete={
                mode === 'register'
                  ? 'new-password'
                  : 'current-password'
              }
              onChange={e =>
                setPassword(e.target.value)
              }
              required
            />
          </label>
        )}

        <button
          type="submit"
          className="primary"
          disabled={loading}
        >
          {loading
            ? 'İşleniyor…'
            : mode === 'register'
              ? 'Kayıt ol'
              : mode === 'forgot'
                ? 'Şifre yenileme bağlantısı gönder'
                : 'Giriş yap'}
        </button>
      </form>

      <div className="actions">
        {mode === 'login' ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                changeMode('register')
              }
            >
              Oyuncu hesabı oluştur
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() =>
                changeMode('forgot')
              }
            >
              Şifremi unuttum
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              changeMode('login')
            }
          >
            Giriş ekranına dön
          </button>
        )}
      </div>

      {renderMessages()}
    </section>
  );
}
