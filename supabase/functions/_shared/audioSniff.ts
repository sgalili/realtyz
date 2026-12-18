// Checks the first bytes of an upload so only real audio files are accepted,
// whatever type or extension the caller claims.
export function looksLikeAudio(b: Uint8Array): boolean {
  if (!b || b.length < 12) return false;
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (s(0, 3) === "ID3") return true; // mp3 with tag
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return true; // mp3 / aac frame
  if (s(0, 4) === "RIFF" && s(8, 4) === "WAVE") return true; // wav
  if (s(4, 4) === "ftyp") return true; // m4a / mp4
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true; // webm
  if (s(0, 4) === "OggS") return true; // ogg
  if (s(0, 4) === "fLaC") return true; // flac
  return false;
}
