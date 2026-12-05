/**
 * Backward-compatibility contract for resumable downloads.
 *
 * Checkpoints are persisted in the user's browser. After the extension updates, a
 * checkpoint saved by an earlier release must still parse, its fingerprint must
 * still match the re-fetched source, and the resume position must be recoverable.
 * Otherwise every unfinished download fails with `refreshedPlaylistMismatch`.
 *
 * DO NOT edit the expected fingerprints or the files in fixtures/checkpoints/ to
 * make a failing test pass. If a fingerprint or checkpoint format must change,
 * introduce a new version (e.g. `hls-v2`), keep accepting the old one, and ADD a
 * new fixture saved by the new release.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dashPlanFingerprint, dashTrackFingerprint, reconcileDashTrackFile } from '../src/core/dash/resume';
import type { DashDownloadPlan, ResolvedDashTrack } from '../src/core/dash/download-dash';
import { hlsPlaylistFingerprint, reconcileCheckpointFile } from '../src/core/hls/resume';
import { parseHlsPlaylist, type HlsMediaPlaylist } from '../src/core/protocols/hls';
import { downloadCheckpointSchema } from '../src/shared/download-task';

function mediaPlaylist(text: string, url = 'https://cdn.example/show/index.m3u8?token=a'): HlsMediaPlaylist {
  const parsed = parseHlsPlaylist(text, url);
  if (parsed.type !== 'media') throw new Error('Expected a media playlist.');
  return parsed;
}

function withStreamRoles(playlist: HlsMediaPlaylist, roles: Array<'video' | 'audio'>): HlsMediaPlaylist {
  playlist.segments.forEach((segment, index) => { segment.streamRole = roles[index]!; });
  return playlist;
}

function dashResource(path: string, byteRange?: { offset: number; length: number }) {
  return { url: `https://cdn.example/dash/${path}?sign=a`, ...(byteRange ? { byteRange } : {}) };
}

const dashVideo: ResolvedDashTrack = {
  id: 'v1080', kind: 'video', codecs: 'avc1.640028', width: 1920, height: 1080,
  initialization: dashResource('video-init.mp4'),
  segments: [dashResource('video-1.m4s'), dashResource('video-2.m4s')],
};
const dashAudio: ResolvedDashTrack = {
  id: 'a128', kind: 'audio', codecs: 'mp4a.40.2',
  initialization: dashResource('audio.mp4', { offset: 0, length: 800 }),
  segments: [dashResource('audio.mp4', { offset: 800, length: 4000 }), dashResource('audio.mp4', { offset: 4800, length: 4000 })],
};

describe('resume fingerprints saved by earlier releases', () => {
  it.each([
    {
      shape: 'MPEG-TS segments',
      playlist: () => mediaPlaylist('#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:20\n#EXTINF:4,\none.ts?sign=a\n#EXTINF:4,\ntwo.ts?sign=a\n#EXT-X-ENDLIST'),
      fingerprint: 'hls-v1:20:2:97b20c30',
    },
    {
      shape: 'byte-range segments in one file',
      playlist: () => mediaPlaylist('#EXTM3U\n#EXT-X-VERSION:4\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:6,\n#EXT-X-BYTERANGE:1000@0\nmovie.ts\n#EXTINF:6,\n#EXT-X-BYTERANGE:1500\nmovie.ts\n#EXT-X-ENDLIST'),
      fingerprint: 'hls-v1:0:2:1ecaabd6',
    },
    {
      shape: 'fMP4 segments with an initialization map',
      playlist: () => mediaPlaylist('#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-MEDIA-SEQUENCE:1\n#EXT-X-MAP:URI="init.mp4?sign=a"\n#EXTINF:2.002,\nseg-1.m4s?sign=a\n#EXTINF:2.002,\nseg-2.m4s?sign=a\n#EXT-X-ENDLIST'),
      fingerprint: 'hls-v1:1:2:466833ad',
    },
    {
      shape: 'merged video and audio stream roles',
      playlist: () => withStreamRoles(
        mediaPlaylist('#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:4,\nv1.ts\n#EXTINF:4,\na1.aac\n#EXT-X-ENDLIST'),
        ['video', 'audio'],
      ),
      fingerprint: 'hls-v1:0:2:4f837dd2',
    },
  ])('keeps the HLS fingerprint for $shape', ({ playlist, fingerprint }) => {
    expect(hlsPlaylistFingerprint(playlist())).toBe(fingerprint);
  });

  it('keeps DASH track and plan fingerprints', () => {
    const plan: DashDownloadPlan = { video: dashVideo, audio: dashAudio, totalSegments: 4 };
    expect(dashTrackFingerprint(dashVideo)).toBe('dash-track-v1:2:a1b08111');
    expect(dashTrackFingerprint(dashAudio)).toBe('dash-track-v1:2:046748b8');
    expect(dashPlanFingerprint(plan)).toBe('dash-plan-v1:dash-track-v1:2:a1b08111:dash-track-v1:2:046748b8');
  });
});

// Every file in fixtures/checkpoints/ is a checkpoint exactly as an earlier release stored it.
const fixtureDirectory = new URL('./fixtures/checkpoints/', import.meta.url);
const fixtures = readdirSync(fixtureDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => ({ name, ...JSON.parse(readFileSync(new URL(name, fixtureDirectory), 'utf8')) as {
    protocol: 'hls' | 'dash';
    savedBy: string;
    [key: string]: unknown;
  } }));

describe('resuming checkpoints saved by earlier releases', () => {
  it('has at least one frozen fixture per protocol', () => {
    expect(new Set(fixtures.map(({ protocol }) => protocol))).toEqual(new Set(['hls', 'dash']));
  });

  it.each(fixtures.filter(({ protocol }) => protocol === 'hls'))('resumes $name (saved by $savedBy)', (fixture) => {
    const { playlist, checkpoint: stored, partialFileSize, expectedResume } = fixture as unknown as {
      playlist: { url: string; text: string };
      checkpoint: unknown;
      partialFileSize: number;
      expectedResume: unknown;
    };
    const checkpoint = downloadCheckpointSchema.parse(stored);
    if (checkpoint.version !== 1) throw new Error('Expected an HLS checkpoint.');
    const refreshed = mediaPlaylist(playlist.text, playlist.url);

    expect(hlsPlaylistFingerprint(refreshed)).toBe(checkpoint.playlistFingerprint);
    expect(refreshed.segments).toHaveLength(checkpoint.totalSegments);
    expect(reconcileCheckpointFile(checkpoint, partialFileSize)).toEqual(expectedResume);
  });

  it.each(fixtures.filter(({ protocol }) => protocol === 'dash'))('resumes $name (saved by $savedBy)', (fixture) => {
    const { plan, checkpoint: stored, partialFileSizes, expectedResume } = fixture as unknown as {
      plan: { video: ResolvedDashTrack; audio: ResolvedDashTrack };
      checkpoint: unknown;
      partialFileSizes: { video: number; audio: number };
      expectedResume: { video: unknown; audio: unknown };
    };
    const checkpoint = downloadCheckpointSchema.parse(stored);
    if (checkpoint.version !== 2) throw new Error('Expected a DASH checkpoint.');
    const refreshedPlan: DashDownloadPlan = {
      ...plan,
      totalSegments: plan.video.segments.length + plan.audio.segments.length,
    };

    expect(dashPlanFingerprint(refreshedPlan)).toBe(checkpoint.planFingerprint);
    for (const kind of ['video', 'audio'] as const) {
      const track = checkpoint.tracks[kind];
      expect(dashTrackFingerprint(refreshedPlan[kind])).toBe(track.fingerprint);
      expect(reconcileDashTrackFile(track, partialFileSizes[kind])).toEqual(expectedResume[kind]);
    }
  });
});
