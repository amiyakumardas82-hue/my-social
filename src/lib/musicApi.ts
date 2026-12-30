export interface MusicTrack {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  artworkUrl: string;
  previewUrl: string;
  externalUrl: string;
}

export const MUSIC_GENRES = [
  'All',
  'Pop',
  'Hip-Hop',
  'Electronic',
  'R&B',
  'Indie',
  'Rock',
  'Lo-Fi',
  'Afrobeats',
] as const;

interface ItunesTrackResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  previewUrl?: string;
  trackViewUrl?: string;
}

interface ItunesSearchResponse {
  results?: ItunesTrackResult[];
}

function upgradeArtwork(url?: string): string {
  if (!url) return '';
  return url.replace(/\/100x100bb\./, '/600x600bb.').replace(/\/60x60bb\./, '/400x400bb.');
}

function clampText(raw: string | undefined, max: number): string {
  return (raw || '').trim().slice(0, max);
}

export async function searchLicensedMusic(
  query: string,
  genre: string,
  signal?: AbortSignal,
): Promise<MusicTrack[]> {
  const cleanedQuery = query.trim();
  const activeGenre = genre && genre !== 'All' ? genre.trim() : '';
  const term = [cleanedQuery, activeGenre].filter(Boolean).join(' ').trim() || 'top hits';

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', term);
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('limit', '24');

  const response = await fetch(url.toString(), {
    method: 'GET',
    signal,
  });

  if (!response.ok) {
    throw new Error(`Music catalog returned HTTP ${response.status}.`);
  }

  const data = (await response.json()) as ItunesSearchResponse;
  const rows = Array.isArray(data.results) ? data.results : [];

  const tracks: MusicTrack[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const id = row.trackId ? String(row.trackId) : '';
    const title = clampText(row.trackName, 120);
    const artist = clampText(row.artistName, 120);
    const previewUrl = clampText(row.previewUrl, 2000);

    if (!id || !title || !artist || !previewUrl || seen.has(id)) continue;
    seen.add(id);

    tracks.push({
      trackId: id.slice(0, 64),
      title,
      artist,
      album: clampText(row.collectionName, 120),
      genre: clampText(row.primaryGenreName, 48),
      artworkUrl: clampText(upgradeArtwork(row.artworkUrl100 || row.artworkUrl60), 2000),
      previewUrl,
      externalUrl: clampText(row.trackViewUrl, 2000),
    });
  }

  return tracks;
}
