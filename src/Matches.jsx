import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

const emptyForm = {
  match_date: '',
  start_time: '',
  end_time: '',
  venue_id: '',
  season_id: '',
  description: '',
  team_a_name: 'A Takımı',
  team_b_name: 'B Takımı',
  score_a: '',
  score_b: '',
  status: 'planned'
};

const attendanceOptions = {
  pending: 'Belirlenmedi',
  attended: 'Katıldı',
  excused: 'Mazeretli',
  unexcused: 'Mazeretsiz'
};

const statusLabels = {
  planned: 'Planlandı',
  completed: 'Tamamlandı',
  cancelled: 'İptal edildi'
};

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function mapLink(venue) {
  if (!venue) return null;

  try {
    const url = new URL(venue.maps_url);
    if (url.protocol === 'https:') return url.href;
  } catch {
    // Koordinat bağlantısı kullanılabilir.
  }

  if (venue.latitude != null && venue.longitude != null) {
    return (
      'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(
        `${venue.latitude},${venue.longitude}`
      )
    );
  }

  return null;
}

export default function Matches({
  session,
  isAdmin = false,
  isMainAdmin = false
}) {
  const formRef = useRef(null);
  const [matches, setMatches] = useState([]);
  const [players, setPlayers] = useState([]);
  const [venues, setVenues] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [roster, setRoster] = useState({});
  const [editingMatch, setEditingMatch] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [weather, setWeather] = useState({});
  const [weatherLoading, setWeatherLoading] = useState({});
  const [expandedMatch, setExpandedMatch] = useState(null);
  const [matchDetails, setMatchDetails] = useState(null);

  async function fetchAll() {
    const results = await Promise.all([
      supabase
        .from('matches')
        .select(`
          *,
          venues (
            name,
            address,
            maps_url,
            latitude,
            longitude
          )
        `)
        .eq('league_id', LEAGUE_ID)
        .order('match_date', { ascending: false }),
