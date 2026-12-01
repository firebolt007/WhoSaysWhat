// The web/1 fields used by this frontend. These describe downloaded data;
// TypeScript does not validate JSON at runtime.
export interface Manifest {
  schema: "web/1";
  identity: { schema: "entry_ids/1"; field: "uuid" };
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
  uuid: string;
  start_ms: number;
  text: string;
  speakers: string[];
  speaker_labels: string[];
  translations?: {
    zh?: {
      text: string;
      confidence: number;
    };
  };
}
