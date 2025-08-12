export function chunkText(text, maxLen = 800) {
  const words = text.split(/\s+/);
  const chunks = [];
  let current = [];
  let len = 0;
  for (const w of words) {
    if (len + w.length + 1 > maxLen) {
      chunks.push(current.join(' '));
      current = [w];
      len = w.length;
    } else {
      current.push(w);
      len += w.length + 1;
    }
  }
  if (current.length) chunks.push(current.join(' '));
  return chunks;
}


