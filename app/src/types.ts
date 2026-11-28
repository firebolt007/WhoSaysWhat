// The schema-v3 fields used by this frontend. These describe downloaded data;
// TypeScript does not validate JSON at runtime.
export interface Manifest {
  episodes: {
    episode: number;
    netflix_episode: string;
    counts: {
      spoken_lines: number;
      resolved_speaker_lines: number;
      aligned?: number;
      low_confidence_alignments?: number;
    };
  }[];
}

export interface SubtitleLine {
  id: string;
  start_ms: number;
  text: string;
  speakers: string[];
  translations?: {
    zh?: {
      text: string;
      confidence: number;
    };
  };
}
