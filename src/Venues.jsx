import React, { useEffect, useRef, useState } from 'react';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration } from './supabase';
import MatchWeather from './MatchWeather';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

const emptyForm = {
  name: '',
  address: '',
  maps_url: '',
  latitude: '',
  longitude: '',
  field_fee: '7500', water_fee: '13', keeper_fee: '850', keeper_count: '2'
};

export default function Venues({ session, isAdmin = false }) {
  const formRef = useRef(null);
  const [venues, setVenues] = useState([]);
  const [currentMatch, setCurrentMatch] = useState(null);
  const currentVenueId = currentMatch?.venue_id;
  const [form, setForm] = useState({ ...emptyForm });
  const [editingVenue, setEditingVenue] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function fetchVenues() {
    const { data, error } = await supabase
      .from('venues')
      .select('*')
      .eq('league_id', LEAGUE_ID)
      .order('created_at', { ascending: true });

    if (error) throw error;

    return data || [];
  }

  async function fetchCurrentMatch() {
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());
    const { data, error } = await supabase
      .from('matches')
      .select('venue_id, match_date, start_time')
      .eq('league_id', LEAGUE_ID)
      .eq('status', 'planned')
      .gte('match_date', today)
      .order('match_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function fetchVenueData() {
    const [list, current] = await Promise.all([
      fetchVenues(),
      fetchCurrentMatch().catch(() => null)
    ]);
    return { list, current };
  }

  async function loadVenues() {
    const { list, current } = await fetchVenueData();
    setVenues(list);
    setCurrentMatch(current);
  }

  useEffect(() => {
    let cancelled = false;

    setVenues([]);
    setCurrentMatch(null);
    setForm({ ...emptyForm });
    setEditingVenue(null);
    setMessage('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      const userId = session?.user?.id;
      const generation = viewSnapshotGeneration();
      const cached = !isAdmin ? readViewSnapshot(userId, 'venues') : null;
      if (cached) { setVenues(cached.list); setCurrentMatch(cached.current); }
      setLoading(!cached);

      try {
        const { list, current } = await fetchVenueData();

        if (!cancelled) {
          setVenues(list);
          setCurrentMatch(current);
          if (!isAdmin) writeViewSnapshot(userId, 'venues', { list, current }, generation);
        }
      } catch (error) {
        if (!cancelled) {
          setVenues([]); setCurrentMatch(null);
          setMessage(`Sahalar yüklenemedi: ${error.message}`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  function changeField(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  function resetForm() {
    setForm({ ...emptyForm });
    setEditingVenue(null);
  }

  function startEditing(venue) {
    setEditingVenue(venue);

    setForm({
      name: venue.name || '',
      address: venue.address || '',
      maps_url: venue.maps_url || '',
      latitude: venue.latitude != null
        ? String(venue.latitude)
        : '',
      longitude: venue.longitude != null
        ? String(venue.longitude)
        : '',
      ...Object.fromEntries(['field_fee','water_fee','keeper_fee','keeper_count'].map(k=>[k,String(venue[k] ?? emptyForm[k])]))
    });

    setMessage('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function validateForm() {
    if (!form.name.trim()) {
      throw new Error('Saha adı zorunludur.');
    }

    for (const k of ['field_fee','water_fee','keeper_fee','keeper_count']) {
      if (form[k].trim()==='' || !Number.isFinite(Number(form[k])) || Number(form[k])<0 || Number(form[k])>9999999999) throw new Error('Ücret bilgileri geçerli ve negatif olmayan sayılar olmalıdır.');
    }
    if (!Number.isInteger(Number(form.keeper_count)) || Number(form.keeper_count)>20) throw new Error('Kaleci sayısı 0–20 arasında tam sayı olmalıdır.');
    const hasLatitude = form.latitude.trim() !== '';
    const hasLongitude = form.longitude.trim() !== '';

    if (hasLatitude !== hasLongitude) {
      throw new Error(
        'Enlem ve boylam birlikte girilmelidir.'
      );
    }

    if (hasLatitude && hasLongitude) {
      const latitude = Number(form.latitude);
      const longitude = Number(form.longitude);

      if (
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90
      ) {
        throw new Error('Enlem bilgisi geçersiz.');
      }

      if (
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new Error('Boylam bilgisi geçersiz.');
      }
    }

    if (form.maps_url.trim()) {
      let url;

      try {
        url = new URL(form.maps_url.trim());
      } catch {
        throw new Error('Harita bağlantısı geçersiz.');
      }

      if (url.protocol !== 'https:') {
        throw new Error(
          'Harita bağlantısı HTTPS ile başlamalıdır.'
        );
      }
    }
  }

  function venuePayload() {
    return {
      name: form.name.trim(),
      address: form.address.trim() || null,
      maps_url: form.maps_url.trim() || null,
      latitude: form.latitude.trim()
        ? Number(form.latitude)
        : null,
      longitude: form.longitude.trim()
        ? Number(form.longitude)
        : null,
      ...Object.fromEntries(['field_fee','water_fee','keeper_fee','keeper_count'].map(k=>[k,Number(form[k])]))
    };
  }

  async function saveVenue(event) {
    event.preventDefault();

    if (!supabase || !session || !isAdmin || loading) {
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      validateForm();

      if (editingVenue) {
        const { error } = await supabase
          .from('venues')
          .update(venuePayload())
          .eq('id', editingVenue.id)
          .eq('league_id', LEAGUE_ID)
          .select('id')
          .single();

        if (error) throw error;

        setMessage('Saha bilgileri güncellendi.');
      } else {
        const { error } = await supabase
          .from('venues')
          .insert({
            league_id: LEAGUE_ID,
            ...venuePayload()
          });

        if (error) throw error;

        setMessage('Saha başarıyla eklendi.');
      }

      resetForm();
      await loadVenues();
    } catch (error) {
      setMessage(`İşlem başarısız: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function deleteVenue(venue) {
    if (!supabase || !session || !isAdmin || loading) {
      return;
    }

    const confirmed = window.confirm(
      `"${venue.name}" sahasını silmek istediğine emin misin?`
    );

    if (!confirmed) return;

    setLoading(true);
    setMessage('');

    try {
      const { count, error: checkError } = await supabase
        .from('matches')
        .select('id', {
          count: 'exact',
          head: true
        })
        .eq('venue_id', venue.id);

      if (checkError) throw checkError;

      if (count > 0) {
        throw new Error(
          `Bu sahaya bağlı ${count} maç var. Maç geçmişinin korunması için saha silinemez.`
        );
      }

      const { error } = await supabase
        .from('venues')
        .delete()
        .eq('id', venue.id)
        .eq('league_id', LEAGUE_ID)
        .select('id')
        .single();

      if (error) throw error;

      if (editingVenue?.id === venue.id) {
        resetForm();
      }

      setMessage('Saha başarıyla silindi.');
      await loadVenues();
    } catch (error) {
      setMessage(`Silme işlemi başarısız: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  function safeMapUrl(venue) {
    if (!venue) return null;
    const search = query => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
    const latitude = Number(venue.latitude);
    const longitude = Number(venue.longitude);
    if (venue.latitude != null && venue.longitude != null &&
        String(venue.latitude).trim() !== '' && String(venue.longitude).trim() !== '' &&
        Number.isFinite(latitude) && Number.isFinite(longitude) &&
        Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      return search(`${latitude},${longitude}`);
    }
    const address = [venue.name, venue.address].filter(value => typeof value === 'string' && value.trim()).join(', ');
    if (address) return search(address);
    try {
      const url = new URL(venue.maps_url);
      if (url.protocol === 'https:') return url.href;
    } catch {
      // Geçersiz bağlantı gösterilmez.
    }
    return null;
  }

  const currentVenue = venues.find(venue => venue.id === currentVenueId);
  const otherVenues = currentVenue ? venues.filter(venue => venue.id !== currentVenue.id) : venues;
  const renderVenueCard = venue => {
            const mapUrl = safeMapUrl(venue);

            return (
              <article className="tile" key={venue.id}>
                {venue.id === currentVenueId && (
                  <strong className="epp-current-match">Güncel maçın sahası</strong>
                )}
                <strong>{venue.name}</strong>

                <p>
                  {venue.address || 'Adres belirtilmedi'}
                </p>

                <p className="muted">
                  {venue.latitude != null &&
                   venue.longitude != null
                    ? 'Hava durumu altyapısı hazır'
                    : 'Koordinat bilgisi eksik'}
                </p>

                <div className="fee-lines">
                  <strong>Ücretlendirme</strong>
                  <div><span>Saha</span><b>{Number(venue.field_fee).toLocaleString('tr-TR')} TL</b></div>
                  <div><span>Kişi başı su</span><b>{Number(venue.water_fee).toLocaleString('tr-TR')} TL</b></div>
                  <div><span>Kaleci ({venue.keeper_count} × {Number(venue.keeper_fee).toLocaleString('tr-TR')})</span><b>{(Number(venue.keeper_fee)*venue.keeper_count).toLocaleString('tr-TR')} TL</b></div>
                </div>
                {venue.id === currentVenueId && (
                  <MatchWeather matchDate={currentMatch.match_date} startTime={currentMatch.start_time} latitude={venue.latitude} longitude={venue.longitude}/>
                )}

                {mapUrl && (
                  <p>
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Haritada aç
                    </a>
                  </p>
                )}

                {isAdmin && (
                  <div className="actions">
                    <button
                      type="button"
                      onClick={() => startEditing(venue)}
                      disabled={loading}
                    >
                      Düzenle
                    </button>

                    <button
                      type="button"
                      className="danger"
                      onClick={() => deleteVenue(venue)}
                      disabled={loading}
                    >
                      Sil
                    </button>
                  </div>
                )}
              </article>
            );
  };

  if (!session) {
    return (
      <section className="panel">
        <h2>Sahalar</h2>
        <p>Saha listesini görmek için giriş yapmalısın.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Sahalar</h2>
        <span className="count">
          {venues.length} saha
        </span>
      </div>

      {currentVenue && (
        <div className="player-list">
          {renderVenueCard(currentVenue)}
        </div>
      )}

      {isAdmin && (
        <form ref={formRef} onSubmit={saveVenue}>
          <h3>
            {editingVenue
              ? 'Sahayı düzenle'
              : 'Yeni saha ekle'}
          </h3>

          <label>
            Saha adı
            <input
              value={form.name}
              onChange={e =>
                changeField('name', e.target.value)
              }
              required
            />
          </label>

          <label>
            Adres
            <textarea
              value={form.address}
              onChange={e =>
                changeField('address', e.target.value)
              }
              placeholder="Sahanın açık adresi"
            />
          </label>

          <label>
            Google Maps bağlantısı
            <input
              type="url"
              value={form.maps_url}
              onChange={e =>
                changeField('maps_url', e.target.value)
              }
              placeholder="https://maps.google.com/..."
            />
          </label>

          <label>
            Enlem
            <input
              type="number"
              step="any"
              min="-90"
              max="90"
              value={form.latitude}
              onChange={e =>
                changeField('latitude', e.target.value)
              }
            />
          </label>

          <label>
            Boylam
            <input
              type="number"
              step="any"
              min="-180"
              max="180"
              value={form.longitude}
              onChange={e =>
                changeField('longitude', e.target.value)
              }
            />
          </label>

          <h3>Ücretlendirme</h3>
          {[[ 'field_fee','Saha ücreti (TL)' ],['water_fee','Kişi başı su (TL)'],['keeper_fee','Bir kaleci ücreti (TL)'],['keeper_count','Kaleci sayısı']].map(([key,label])=>(
            <label key={key}>{label}<input type="number" min="0" max={key==='keeper_count'?20:9999999999} step={key==='keeper_count'?'1':'0.01'} required value={form[key]} onChange={e=>changeField(key,e.target.value)}/></label>
          ))}
          <p className="muted">
            Maç saatindeki hava durumu tahmini için
            enlem ve boylam bilgileri gereklidir.
          </p>

          <button
            type="submit"
            className="primary"
            disabled={loading}
          >
            {loading
              ? 'İşleniyor…'
              : editingVenue
                ? 'Değişiklikleri kaydet'
                : 'Sahayı kaydet'}
          </button>

          {editingVenue && (
            <button
              type="button"
              onClick={resetForm}
              disabled={loading}
            >
              İptal
            </button>
          )}
        </form>
      )}

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      <div className="player-list">
        <h3>{currentVenue ? 'Diğer sahalar' : 'Kayıtlı sahalar'}</h3>

        {loading && venues.length === 0 ? (
          <p>Sahalar yükleniyor…</p>
        ) : otherVenues.length === 0 ? (
          <p>{currentVenue ? 'Başka saha kaydı yok.' : 'Henüz saha kaydı yok.'}</p>
        ) : (
          otherVenues.map(renderVenueCard)
        )}
      </div>
    </section>
  );
}
