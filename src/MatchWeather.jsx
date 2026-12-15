import React, { useEffect, useState } from 'react';

const codes = {
  0: 'Açık', 1: 'Az bulutlu', 2: 'Parçalı bulutlu', 3: 'Kapalı',
  45: 'Sisli', 48: 'Kırağılı sis', 51: 'Hafif çisenti', 53: 'Çisenti', 55: 'Yoğun çisenti',
  56: 'Dondurucu çisenti', 57: 'Dondurucu çisenti', 61: 'Hafif yağmur', 63: 'Yağmur', 65: 'Kuvvetli yağmur',
  66: 'Dondurucu yağmur', 67: 'Dondurucu yağmur', 71: 'Hafif kar', 73: 'Kar', 75: 'Kuvvetli kar', 77: 'Kar taneleri',
  80: 'Sağanak', 81: 'Sağanak yağış', 82: 'Kuvvetli sağanak', 85: 'Kar sağanağı', 86: 'Kuvvetli kar sağanağı',
  95: 'Gök gürültülü fırtına', 96: 'Dolu ve fırtına', 99: 'Kuvvetli dolu ve fırtına'
};
const todayInIstanbul = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
const format = (value, unit) => value == null || !Number.isFinite(Number(value))
  ? 'Bilinmiyor' : Number(value).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + unit;

export default function MatchWeather({ matchDate, startTime, latitude, longitude }) {
  const [result, setResult] = useState(null);
  const key = [matchDate, startTime, latitude, longitude].join('|');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const show = data => { if (active) setResult({ key, ...data }); };
    const today = todayInIstanbul();
    if (!matchDate || !startTime) {
      show({ error: 'Tahmin için maç tarihi ve saati gerekli.' });
    } else if (matchDate < today) {
      show({ error: 'Geçmiş maç için hava tahmini gösterilmiyor.' });
    } else if (latitude == null || longitude == null || latitude === '' || longitude === '' ||
      !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude)) ||
      Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180) {
      show({ error: 'Tahmin için saha koordinatları gerekli.' });
    } else if ((Date.parse(matchDate) - Date.parse(today)) / 86400000 >= 16) {
      show({ error: 'Maç tarihi henüz 16 günlük tahmin aralığında değil.' });
    } else {
      show({ loading: true });
      const params = new URLSearchParams({
        latitude, longitude,
        hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,weather_code',
        timezone: 'Europe/Istanbul', forecast_days: '16'
      });
      fetch('https://api.open-meteo.com/v1/forecast?' + params, { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error('Hava durumu servisine ulaşılamadı.');
          return response.json();
        })
        .then(data => {
          const hourly = data.hourly;
          const target = matchDate + 'T' + String(startTime).slice(0,2) + ':00';
          const index = hourly?.time?.indexOf(target) ?? -1;
          if (index < 0) throw new Error('Bu maç saati için tahmin henüz mevcut değil.');
          show({
            description: codes[hourly.weather_code?.[index]] || 'Hava durumu bilinmiyor',
            temperature: hourly.temperature_2m?.[index],
            rain: hourly.precipitation_probability?.[index],
            precipitation: hourly.precipitation?.[index],
            wind: hourly.wind_speed_10m?.[index]
          });
        })
        .catch(error => { if (error.name !== 'AbortError') show({ error: error.message || 'Tahmin alınamadı.' }); });
    }
    return () => { active = false; controller.abort(); };
  }, [key, matchDate, startTime, latitude, longitude]);

  const data = result?.key === key ? result : null;
  return <div className="notice" aria-live="polite" style={{marginBlock:'10px'}}>
    <strong>Maç saatinde hava durumu</strong>
    <p className="muted">{matchDate} · {String(startTime || '').slice(0,5)} · Saatlik tahmin</p>
    {!data || data.loading ? <p>Tahmin alınıyor…</p> : data.error ? <p>{data.error}</p> : <>
      <p><strong>{data.description} · {format(data.temperature, ' °C')}</strong></p>
      <div style={{display:'flex', flexWrap:'wrap', gap:'6px 16px'}}>
        <span>Yağış ihtimali: {format(data.rain, '%')}</span>
        <span>Yağış: {format(data.precipitation, ' mm')}</span>
        <span>Rüzgâr: {format(data.wind, ' km/sa')}</span>
      </div>
      <small className="muted">Kaynak: Open-Meteo · Tahminler değişebilir.</small>
    </>}
  </div>;
}
